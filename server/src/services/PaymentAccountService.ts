import type { MercadoPagoConfig } from '../config/env.js'
import { PaymentAccountStatus } from '../enums/PaymentAccountStatus.js'
import { Errors } from '../errors/AppError.js'
import type { PaymentAccount } from '../generated/prisma/client.js'
import type { PaymentAccountRepository, PaymentAccountTokens } from '../repositories/PaymentAccountRepository.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { AuthUser } from '../types/auth.js'
import { GatewayError, type SellerAuthGateway, type SellerCredentials } from '../types/payment.js'
import type { Clock } from '../utils/clock.js'
import { managesStore, STORE_NOT_FOUND_MESSAGE } from '../utils/storeAccess.js'
import { ConnectStateSigner, TokenCipher } from '../utils/tokenCipher.js'

export interface PaymentAccountServiceDeps {
    accounts: PaymentAccountRepository
    stores: StoreRepository
    // null: Mercado Pago não configurado
    auth: SellerAuthGateway | null
    config: MercadoPagoConfig | null
    // o Mercado Pago devolve o dono da conta para uma página do site
    appUrl: string
    // em produção, uma conta com credencial de teste não recebe dinheiro
    requireLiveMode: boolean
    clock: Clock
    log?: (message: string, error?: unknown) => void
}

export interface PublicPaymentAccount {
    // a plataforma configurou o Mercado Pago: dá para conectar
    available: boolean
    // null: sem conta, a loja só recebe na entrega
    status: Exclude<PaymentAccountStatus, 'DISCONNECTED'> | null
    // número da conta no Mercado Pago, para o dono conferir qual é
    accountNumber: string | null
    connectedAt: Date | null
}

// igual à Redirect URL cadastrada na aplicação do Mercado Pago
export const CONNECT_CALLBACK_PATH = '/conectar-mercado-pago'

// o código do Mercado Pago vale 10 min; sobra tempo para o login e a leitura
const STATE_TTL_MS = 30 * 60_000
// o token vale 180 dias: a renovação começa 30 dias antes, no primeiro uso
const RENEW_BEFORE_MS = 30 * 24 * 60 * 60_000
// renovação que falhou, ou que parou no meio: tenta de novo depois de 1 h
const RENEW_RETRY_MS = 60 * 60_000

const EXPIRED_LINK_MESSAGE = 'O link de conexão não vale mais. Comece de novo pelo painel da loja.'

const contextOf = ({ storeId, providerUserId }: Pick<PaymentAccount, 'storeId' | 'providerUserId'>): string =>
    `${storeId}:${providerUserId}`

// Contas do Mercado Pago das lojas. O dono da loja autoriza a plataforma uma vez
// (OAuth); daí em diante, cada cobrança online é criada com o token da loja e o
// dinheiro cai direto na conta dela. Os tokens ficam cifrados e nunca saem do
// servidor.
export class PaymentAccountService {
    private readonly cipher: TokenCipher | null
    private readonly states: ConnectStateSigner | null
    private readonly log: (message: string, error?: unknown) => void

    constructor(private readonly deps: PaymentAccountServiceDeps) {
        const key = deps.config?.tokenKey
        this.cipher = key ? new TokenCipher(key) : null
        this.states = key ? new ConnectStateSigner(key) : null
        this.log = deps.log ?? ((message, error) => console.error(message, error))
    }

    // ---- painel da loja (ADMIN ou LOJISTA dela) ----

    async status(storeId: string, viewer: AuthUser): Promise<PublicPaymentAccount> {
        await this.requireStore(storeId, viewer)
        return this.toPublic(await this.deps.accounts.findCurrent(storeId))
    }

    // endereço da página do Mercado Pago em que o dono da conta autoriza
    async start(storeId: string, viewer: AuthUser): Promise<string> {
        await this.requireStore(storeId, viewer)
        const { auth, states } = this.requireConfigured()
        const expiresAt = new Date(this.deps.clock().getTime() + STATE_TTL_MS)
        return auth.authorizationUrl({
            state: states.sign({ storeId, userId: viewer.id }, expiresAt),
            redirectUri: this.redirectUri,
        })
    }

    // Volta do Mercado Pago: troca o código pelo acesso à conta. Só quem começou
    // a conexão termina, e na loja em que começou.
    async finish(
        { code, state }: { code: string; state: string },
        viewer: AuthUser
    ): Promise<{ storeId: string; account: PublicPaymentAccount }> {
        const { auth, states, cipher } = this.requireConfigured()
        const started = states.verify(state, this.deps.clock())
        if (!started || started.userId !== viewer.id) throw Errors.invalidOperation(EXPIRED_LINK_MESSAGE)
        const { storeId } = started
        await this.requireStore(storeId, viewer)

        let credentials: SellerCredentials
        try {
            credentials = await auth.exchangeCode({ code, redirectUri: this.redirectUri })
        } catch (error) {
            this.log(`Mercado Pago: falha ao conectar a conta da loja ${storeId}`, error)
            if (error instanceof GatewayError && !error.isTransient) {
                throw Errors.invalidOperation('O Mercado Pago não confirmou a autorização. Tente conectar de novo.')
            }
            throw Errors.paymentUnavailable('O Mercado Pago não respondeu. Tente conectar de novo em instantes.')
        }
        if (this.deps.requireLiveMode && !credentials.liveMode) {
            throw Errors.invalidOperation('Esta é uma conta de teste do Mercado Pago. Entre com a conta de verdade da loja.')
        }

        const { providerUserId } = credentials
        const account = await this.deps.accounts.connect({
            storeId,
            providerUserId,
            ...this.encrypt(cipher, credentials, contextOf({ storeId, providerUserId })),
            connectedAt: this.deps.clock(),
        })
        return { storeId, account: this.toPublic(account) }
    }

    // A loja volta a receber só na entrega. O acesso continua guardado para
    // estornar os pedidos que ela já recebeu online.
    async disconnect(storeId: string, viewer: AuthUser): Promise<PublicPaymentAccount> {
        await this.requireStore(storeId, viewer)
        await this.deps.accounts.disconnect(storeId)
        return this.toPublic(null)
    }

    // ---- cobranças (PaymentService) ----

    // a conta que recebe os pagamentos online da loja; null: ela não recebe online
    async receiving(storeId: string): Promise<PaymentAccount | null> {
        const account = await this.deps.accounts.findCurrent(storeId)
        return account?.status === PaymentAccountStatus.CONNECTED ? account : null
    }

    listByProviderUserId(providerUserId: string): Promise<PaymentAccount[]> {
        return this.deps.accounts.listByProviderUserId(providerUserId)
    }

    // Chama o Mercado Pago com o token da conta. Se ele não aceitar mais o token,
    // a conta passa a "reconectar" e a loja deixa de oferecer pagamento online.
    async withToken<T>(accountId: string, call: (sellerToken: string) => Promise<T>): Promise<T> {
        const account = await this.deps.accounts.findById(accountId)
        if (!account) throw new GatewayError(`Conta de pagamento ${accountId} não existe`, 401, 'account_not_found')
        try {
            return await call(await this.freshToken(account))
        } catch (error) {
            if (!(error instanceof GatewayError) || !error.isUnauthorized) throw error
            // outra requisição pode ter renovado o token no meio do caminho
            const current = await this.deps.accounts.findById(accountId)
            if (current && current.accessToken !== account.accessToken) return call(this.decrypt(current))
            this.log(`Mercado Pago: o acesso à conta da loja ${account.storeId} não vale mais`, error)
            await this.deps.accounts.markReconnect(accountId, account.accessToken)
            throw error
        }
    }

    private async freshToken(account: PaymentAccount): Promise<string> {
        const token = this.decrypt(account)
        const { auth, cipher } = this.requireConfigured()
        const now = this.deps.clock()
        const renewable = account.status === PaymentAccountStatus.CONNECTED && account.refreshToken !== null
        if (!renewable || now.getTime() < account.expiresAt.getTime() - RENEW_BEFORE_MS) return token

        // O refresh token vale uma vez só: quem não reservou a renovação segue com o
        // token atual, que ainda vale por dias
        const claimed = await this.deps.accounts.claimRenewal(account.id, now, new Date(now.getTime() - RENEW_RETRY_MS))
        if (!claimed) return token
        try {
            const renewed = await auth.refresh(cipher.decrypt(account.refreshToken!, contextOf(account)))
            if (renewed.providerUserId !== account.providerUserId) throw new Error('a renovação devolveu outra conta')
            await this.deps.accounts.saveRenewal(account.id, this.encrypt(cipher, renewed, contextOf(account)))
            return renewed.accessToken
        } catch (error) {
            this.log(`Mercado Pago: falha ao renovar o acesso à conta da loja ${account.storeId}`, error)
            return token
        }
    }

    private encrypt(cipher: TokenCipher, credentials: SellerCredentials, context: string): PaymentAccountTokens {
        const { accessToken, refreshToken, expiresInSeconds } = credentials
        return {
            accessToken: cipher.encrypt(accessToken, context),
            refreshToken: refreshToken && cipher.encrypt(refreshToken, context),
            expiresAt: new Date(this.deps.clock().getTime() + expiresInSeconds * 1000),
        }
    }

    // a chave mudou (MERCADO_PAGO_TOKEN_KEY): só uma nova autorização resolve
    private decrypt(account: PaymentAccount): string {
        try {
            return this.requireConfigured().cipher.decrypt(account.accessToken, contextOf(account))
        } catch (error) {
            this.log(`Mercado Pago: o token da loja ${account.storeId} não abre com a chave atual`, error)
            throw new GatewayError('Token da loja ilegível', 401, 'token_unreadable')
        }
    }

    private toPublic(account: PaymentAccount | null): PublicPaymentAccount {
        const inUse = account !== null && account.status !== PaymentAccountStatus.DISCONNECTED
        return {
            available: this.deps.auth !== null && this.cipher !== null,
            status: inUse ? (account.status as PublicPaymentAccount['status']) : null,
            accountNumber: inUse ? account.providerUserId : null,
            connectedAt: inUse ? account.connectedAt : null,
        }
    }

    private get redirectUri(): string {
        return `${this.deps.appUrl}${CONNECT_CALLBACK_PATH}`
    }

    // loja de outra pessoa responde como inexistente
    private async requireStore(storeId: string, viewer: AuthUser): Promise<void> {
        const allowed = managesStore(viewer, storeId) && (await this.deps.stores.findById(storeId)) !== null
        if (!allowed) throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
    }

    private requireConfigured(): { auth: SellerAuthGateway; states: ConnectStateSigner; cipher: TokenCipher } {
        const { auth } = this.deps
        if (!auth || !this.states || !this.cipher) {
            throw Errors.paymentUnavailable('O pagamento online ainda não foi ligado na plataforma.')
        }
        return { auth, states: this.states, cipher: this.cipher }
    }
}

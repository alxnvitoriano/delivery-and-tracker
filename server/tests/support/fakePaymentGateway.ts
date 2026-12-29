import {
    GatewayError,
    type GatewayPayment,
    type NewGatewayPayment,
    type PaymentGateway,
    type RefundOutcome,
    type SellerAuthGateway,
    type SellerCredentials,
} from '../../src/types/payment.js'

type Action = 'get' | 'cancel' | 'refund'

export const TEST_SELLER_ID = '700100'
export const TEST_SELLER_TOKEN = 'APP_USR-token-da-loja'

// Mercado Pago falso: guarda os pagamentos em memória e segue as regras da
// Payments API que a loja usa (cancelar só o que não foi pago, estornar só o que
// foi). Só responde a tokens conhecidos, e cada um só vê os próprios pagamentos.
export class FakePaymentGateway implements PaymentGateway {
    readonly created: NewGatewayPayment[] = []
    readonly calls: string[] = []
    // token -> vendedor
    readonly sellers = new Map([[TEST_SELLER_TOKEN, TEST_SELLER_ID]])
    private readonly payments = new Map<string, GatewayPayment & { sellerId: string }>()
    private readonly byIdempotencyKey = new Map<string, string>()
    private sequence = 0
    // resultado da próxima criação: estado do pagamento ou um erro
    private nextCreate: { status: string; statusDetail: string } | GatewayError | undefined
    private readonly nextFailure = new Map<Action, GatewayError>()
    // o próximo estorno fica em processamento
    refundProcessing = false

    willCreate(outcome: { status: string; statusDetail: string } | GatewayError): void {
        this.nextCreate = outcome
    }

    // a próxima chamada desta ação falha
    willFail(action: Action, error: GatewayError): void {
        this.nextFailure.set(action, error)
    }

    // como se o cliente pagasse o Pix
    pay(id: string): void {
        this.set(id, 'approved', 'accredited')
    }

    set(id: string, status: string, statusDetail: string): void {
        this.payments.set(id, { ...this.stored(id), status, statusDetail })
    }

    // o dono do pagamento, no Mercado Pago
    sellerOf(id: string): string {
        return this.stored(id).sellerId
    }

    lastPaymentId(): string {
        const id = String(1_000_000 + this.sequence)
        if (!this.payments.has(id)) throw new Error('nenhum pagamento criado')
        return id
    }

    async createPayment(sellerToken: string, input: NewGatewayPayment): Promise<GatewayPayment> {
        this.calls.push('create')
        this.created.push(input)
        const outcome = this.nextCreate
        this.nextCreate = undefined
        if (outcome instanceof GatewayError) throw outcome
        const sellerId = this.authenticate(sellerToken)

        // mesma chave, mesmo pagamento (como a X-Idempotency-Key)
        const repeated = this.byIdempotencyKey.get(input.idempotencyKey)
        if (repeated) return this.read(repeated)

        const isPix = input.method.kind === 'pix'
        const id = String(1_000_000 + ++this.sequence)
        this.payments.set(id, {
            id,
            sellerId,
            status: outcome?.status ?? (isPix ? 'pending' : 'approved'),
            statusDetail: outcome?.statusDetail ?? (isPix ? 'pending_waiting_transfer' : 'accredited'),
            externalReference: input.externalReference,
            amountCents: input.amountCents,
            pix: isPix
                ? { qrCode: `00020126PIX${id}`, qrCodeBase64: 'iVBORw0KGgo=', ticketUrl: `https://mp.test/${id}` }
                : null,
        })
        this.byIdempotencyKey.set(input.idempotencyKey, id)
        return this.read(id)
    }

    async getPayment(sellerToken: string, id: string): Promise<GatewayPayment> {
        this.start('get', id)
        return this.readAs(sellerToken, id)
    }

    async cancelPayment(sellerToken: string, id: string): Promise<GatewayPayment> {
        this.start('cancel', id)
        const { status } = this.readAs(sellerToken, id)
        if (status !== 'pending' && status !== 'in_process') throw new GatewayError('não dá para cancelar', 400, '2018')
        this.set(id, 'cancelled', 'by_collector')
        return this.read(id)
    }

    async refundPayment(sellerToken: string, id: string): Promise<RefundOutcome> {
        this.start('refund', id)
        if (this.readAs(sellerToken, id).status !== 'approved') throw new GatewayError('não dá para estornar', 400, '2063')
        if (this.refundProcessing) return 'processing'
        this.set(id, 'refunded', 'refunded')
        return 'refunded'
    }

    private start(action: Action, id: string): void {
        this.calls.push(`${action}:${id}`)
        const error = this.nextFailure.get(action)
        if (!error) return
        this.nextFailure.delete(action)
        throw error
    }

    private authenticate(sellerToken: string): string {
        const sellerId = this.sellers.get(sellerToken)
        if (!sellerId) throw new GatewayError('invalid access token', 401, 'unauthorized')
        return sellerId
    }

    private readAs(sellerToken: string, id: string): GatewayPayment {
        const sellerId = this.authenticate(sellerToken)
        if (this.payments.get(id)?.sellerId !== sellerId) throw new GatewayError('não encontrado', 404, '2000')
        return this.read(id)
    }

    // como o pagamento está no Mercado Pago
    read(id: string): GatewayPayment {
        const { sellerId: _sellerId, ...payment } = this.stored(id)
        return payment
    }

    private stored(id: string) {
        const payment = this.payments.get(id)
        if (!payment) throw new Error(`pagamento ${id} não existe no Mercado Pago falso`)
        return payment
    }
}

// OAuth falso: cada código autorizado vira as credenciais combinadas
export class FakeSellerAuth implements SellerAuthGateway {
    readonly calls: string[] = []
    readonly codes = new Map<string, SellerCredentials>()
    // refresh token (de uso único) -> credenciais novas
    readonly renewals = new Map<string, SellerCredentials>()
    failNext: GatewayError | null = null

    authorizationUrl({ state, redirectUri }: { state: string; redirectUri: string }): string {
        return `https://auth.mp.test/authorization?${new URLSearchParams({ state, redirect_uri: redirectUri })}`
    }

    async exchangeCode({ code, redirectUri }: { code: string; redirectUri: string }): Promise<SellerCredentials> {
        this.calls.push(`exchange:${code}:${redirectUri}`)
        return this.spend(this.codes, code)
    }

    async refresh(refreshToken: string): Promise<SellerCredentials> {
        this.calls.push(`refresh:${refreshToken}`)
        return this.spend(this.renewals, refreshToken)
    }

    private spend(source: Map<string, SellerCredentials>, key: string): SellerCredentials {
        const error = this.failNext
        this.failNext = null
        if (error) throw error
        const credentials = source.get(key)
        if (!credentials) throw new GatewayError('Error validating grant', 400, 'invalid_grant')
        source.delete(key)
        return credentials
    }
}

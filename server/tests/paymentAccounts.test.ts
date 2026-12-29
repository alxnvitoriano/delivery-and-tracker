import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Store } from '../src/generated/prisma/client.js'
import { GatewayError, type SellerCredentials } from '../src/types/payment.js'
import { ConnectStateSigner, TokenCipher } from '../src/utils/tokenCipher.js'
import { TEST_SELLER_ID, TEST_SELLER_TOKEN } from './support/fakePaymentGateway.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import {
    DAY_MS,
    MINUTE_MS,
    expectError,
    expectSuccess,
    startTestApp,
    type ApiResponse,
    type Session,
    type TestContext,
} from './support/testApp.js'

interface AccountBody {
    available: boolean
    status: string | null
    accountNumber: string | null
    connectedAt: string | null
}

const CREDENTIALS: SellerCredentials = {
    providerUserId: '241983636',
    accessToken: 'APP_USR-acesso-da-loja',
    refreshToken: 'TG-renovacao-1',
    expiresInSeconds: 15_552_000,
    liveMode: true,
}

const NOT_CONNECTED: AccountBody = { available: true, status: null, accountNumber: null, connectedAt: null }

describe('conta do Mercado Pago da loja: /api/stores/:id/payment-account', () => {
    let ctx: TestContext
    let admin: Session
    let lojista: Session
    let outroLojista: Session
    let outraLoja: Store

    beforeEach(async () => {
        ctx = await startTestApp()
        outraLoja = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé' })
        admin = await ctx.loginAs(UserRole.ADMIN)
        lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
        outroLojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: outraLoja.id })
        ctx.sellerAuth.codes.set('TG-codigo', CREDENTIALS)
    })

    afterEach(async () => {
        await ctx.close()
    })

    const path = (action = '', storeId = PRIMARY_STORE_ID) => `/api/stores/${storeId}/payment-account${action}`

    const accountOf = async (session: Session, storeId = PRIMARY_STORE_ID): Promise<AccountBody> =>
        expectSuccess<{ account: AccountBody }>(
            await ctx.request('GET', path('', storeId), { token: session.accessToken }),
            200
        ).account

    // o que a página do Mercado Pago recebe quando a loja toca em "Conectar"
    const start = async (session: Session, storeId = PRIMARY_STORE_ID): Promise<URLSearchParams> => {
        const res = await ctx.request('POST', path('/connect', storeId), { token: session.accessToken })
        return new URL(expectSuccess<{ url: string }>(res, 200).url).searchParams
    }

    const callback = (session: Session, state: string, code = 'TG-codigo'): Promise<ApiResponse> =>
        ctx.request('POST', '/api/stores/payment-account/callback', { token: session.accessToken, body: { code, state } })

    const stored = async () => (await ctx.repos.paymentAccounts.findCurrent(PRIMARY_STORE_ID))!

    it('o lojista autoriza a conta e a loja passa a receber online', async () => {
        assert.deepEqual(await accountOf(lojista), NOT_CONNECTED)

        const params = await start(lojista)
        assert.equal(params.get('redirect_uri'), 'http://localhost:5173/conectar-mercado-pago')
        const connected: AccountBody = {
            available: true,
            status: 'CONNECTED',
            accountNumber: '241983636',
            connectedAt: ctx.clock.now().toISOString(),
        }
        assert.deepEqual(expectSuccess(await callback(lojista, params.get('state')!), 200), {
            storeId: PRIMARY_STORE_ID,
            account: connected,
        })
        // o Mercado Pago confere se o endereço de volta é o mesmo
        assert.deepEqual(ctx.sellerAuth.calls, ['exchange:TG-codigo:http://localhost:5173/conectar-mercado-pago'])
        assert.deepEqual(await accountOf(admin), connected)
        assert.deepEqual(await accountOf(outroLojista, outraLoja.id), NOT_CONNECTED)
    })

    it('os tokens ficam cifrados no banco e não saem nas respostas', async () => {
        const res = await callback(lojista, (await start(lojista)).get('state')!)
        const account = await stored()
        const everything = JSON.stringify([res.json, account, await accountOf(admin)])
        for (const secret of [CREDENTIALS.accessToken, CREDENTIALS.refreshToken!]) assert.ok(!everything.includes(secret))
        assert.ok(!JSON.stringify(res.json).includes(account.accessToken))
        assert.equal(account.expiresAt.getTime(), ctx.clock.now().getTime() + 180 * DAY_MS)
    })

    it('só quem começou termina: outra pessoa, link alterado ou vencido não conectam', async () => {
        const state = (await start(lojista)).get('state')!
        // alguém tenta fazer o outro lojista (ou o admin) terminar a conexão
        for (const session of [outroLojista, admin]) {
            expectError(await callback(session, state), 400, ErrorCode.INVALID_OPERATION)
        }
        const [payload, signature] = state.split('.')
        for (const forged of [`${payload}x.${signature}`, `${payload}.${signature}x`, 'qualquer-coisa', '.']) {
            expectError(await callback(lojista, forged), 400, ErrorCode.INVALID_OPERATION)
        }
        assert.deepEqual(ctx.sellerAuth.calls, [])

        ctx.clock.advance(31 * MINUTE_MS)
        lojista = { ...lojista, ...(await ctx.login(lojista.user.email)) }
        expectError(await callback(lojista, state), 400, ErrorCode.INVALID_OPERATION)
        assert.deepEqual(await accountOf(lojista), NOT_CONNECTED)
    })

    it('loja de outra pessoa responde como inexistente, e cliente não entra', async () => {
        const cliente = await ctx.loginAs(UserRole.CLIENTE)
        for (const [method, action] of [
            ['GET', ''],
            ['POST', '/connect'],
            ['DELETE', ''],
        ] as const) {
            const as = (token?: string) => ctx.request(method, path(action), { token })
            expectError(await as(), 401, ErrorCode.UNAUTHENTICATED)
            expectError(await as(cliente.accessToken), 403, ErrorCode.FORBIDDEN)
            expectError(await as(outroLojista.accessToken), 404, ErrorCode.NOT_FOUND)
        }
    })

    it('código recusado ou Mercado Pago fora do ar: nada muda, e dá para tentar de novo', async () => {
        const state = (await start(lojista)).get('state')!
        expectError(await callback(lojista, state, 'TG-vencido'), 400, ErrorCode.INVALID_OPERATION)
        ctx.sellerAuth.failNext = new GatewayError('sem resposta', 0, 'network_error')
        expectError(await callback(lojista, state), 503, ErrorCode.PAYMENT_UNAVAILABLE)
        assert.deepEqual(await accountOf(lojista), NOT_CONNECTED)
        expectSuccess(await callback(lojista, state), 200)
    })

    it('desconectar volta a loja para o pagamento na entrega, sem perder o acesso aos estornos', async () => {
        const id = await ctx.connectSeller()
        const res = await ctx.request('DELETE', path(), { token: lojista.accessToken })
        assert.deepEqual(expectSuccess(res, 200), { account: NOT_CONNECTED })
        assert.deepEqual(await accountOf(lojista), NOT_CONNECTED)
        assert.equal((await ctx.repos.paymentAccounts.findById(id))?.status, 'DISCONNECTED')
    })

    it('conectar outra conta substitui a anterior; a mesma conta só atualiza o acesso', async () => {
        const first = await ctx.connectSeller()
        expectSuccess(await callback(lojista, (await start(lojista)).get('state')!), 200)
        assert.equal((await ctx.repos.paymentAccounts.findById(first))?.status, 'DISCONNECTED')
        assert.equal((await stored()).providerUserId, CREDENTIALS.providerUserId)

        assert.equal(await ctx.connectSeller(), first)
        assert.equal((await stored()).providerUserId, TEST_SELLER_ID)
        assert.equal(ctx.repos.paymentAccounts.accounts.size, 2)
    })

    it('sem o Mercado Pago na plataforma, o painel sabe que não dá para conectar', async () => {
        await ctx.close()
        ctx = await startTestApp({ payments: { mercadoPago: null } })
        admin = await ctx.loginAs(UserRole.ADMIN)
        assert.deepEqual(await accountOf(admin), { ...NOT_CONNECTED, available: false })
        expectError(
            await ctx.request('POST', path('/connect'), { token: admin.accessToken }),
            503,
            ErrorCode.PAYMENT_UNAVAILABLE
        )
    })
})

describe('renovação do acesso à conta da loja', () => {
    let ctx: TestContext
    let customer: Session
    let place: () => Promise<ApiResponse>

    beforeEach(async () => {
        ctx = await startTestApp()
        customer = await ctx.loginAs(UserRole.CLIENTE)
        const address = await ctx.request('POST', '/api/addresses', {
            token: customer.accessToken,
            body: { label: 'Casa', address: 'Rua das Flores, 120', city: 'Mucuri', state: 'BA', zip: '45930-000', lat: -18.0878, lng: -39.5525 },
        })
        const addressId = expectSuccess<{ address: { id: string } }>(address, 201).address.id
        const product = await ctx.repos.products.create({
            storeId: PRIMARY_STORE_ID,
            name: 'Banana',
            description: '',
            priceCents: 690,
            originalPriceCents: null,
            image: 'https://cdn.exemplo.com/banana.jpg',
            unit: 'un',
            isAvailable: true,
            isOrganic: false,
            isActive: true,
            searchText: 'banana',
        })
        place = () =>
            ctx.request('POST', '/api/orders', {
                token: customer.accessToken,
                body: { items: [{ productId: product.id, quantity: 1 }], addressId, paymentMethod: 'PIX' },
            })
    })

    afterEach(async () => {
        await ctx.close()
    })

    const renewTo = (refreshToken: string, accessToken: string) => {
        ctx.sellerAuth.renewals.set(refreshToken, {
            ...CREDENTIALS,
            providerUserId: TEST_SELLER_ID,
            accessToken,
            refreshToken: 'TG-renovacao-2',
        })
        ctx.gateway.sellers.set(accessToken, TEST_SELLER_ID)
    }
    const current = async () => (await ctx.repos.paymentAccounts.findCurrent(PRIMARY_STORE_ID))!

    it('com mais de 30 dias de prazo, usa o token que tem', async () => {
        await ctx.connectSeller(PRIMARY_STORE_ID, { refreshToken: 'TG-1', days: 31 })
        expectSuccess(await place(), 201)
        assert.deepEqual(ctx.sellerAuth.calls, [])
    })

    it('perto do fim, renova uma vez e guarda os tokens novos', async () => {
        await ctx.connectSeller(PRIMARY_STORE_ID, { refreshToken: 'TG-1', days: 29 })
        renewTo('TG-1', 'APP_USR-renovado')
        // o token antigo deixa de valer
        ctx.gateway.sellers.delete(TEST_SELLER_TOKEN)

        expectSuccess(await place(), 201)
        expectSuccess(await place(), 201)
        assert.deepEqual(ctx.sellerAuth.calls, ['refresh:TG-1'])
        const account = await current()
        assert.equal(account.status, 'CONNECTED')
        assert.equal(account.renewingAt, null)
        assert.equal(account.expiresAt.getTime(), ctx.clock.now().getTime() + 180 * DAY_MS)
    })

    it('dois pedidos ao mesmo tempo não gastam o mesmo refresh token', async () => {
        await ctx.connectSeller(PRIMARY_STORE_ID, { refreshToken: 'TG-1', days: 29 })
        renewTo('TG-1', 'APP_USR-renovado')
        const results = await Promise.all([place(), place(), place()])
        assert.deepEqual(results.map((res) => res.status), [201, 201, 201])
        assert.deepEqual(ctx.sellerAuth.calls, ['refresh:TG-1'])
        assert.equal((await current()).status, 'CONNECTED')
    })

    it('renovação que falha não para as vendas, e só tenta de novo depois de uma hora', async () => {
        await ctx.connectSeller(PRIMARY_STORE_ID, { refreshToken: 'TG-1', days: 29 })
        ctx.sellerAuth.failNext = new GatewayError('fora do ar', 503, 'http_503')
        expectSuccess(await place(), 201)
        expectSuccess(await place(), 201)
        assert.equal(ctx.sellerAuth.calls.length, 1)

        renewTo('TG-1', 'APP_USR-renovado')
        ctx.clock.advance(61 * MINUTE_MS)
        customer = { ...customer, ...(await ctx.login(customer.user.email)) }
        expectSuccess(await place(), 201)
        assert.equal(ctx.sellerAuth.calls.length, 2)
        assert.equal((await current()).renewingAt, null)
    })

    it('token recusado enquanto outra requisição renovava: usa o novo em vez de pedir reconexão', async () => {
        await ctx.connectSeller(PRIMARY_STORE_ID, { days: 100 })
        const createPayment = ctx.gateway.createPayment.bind(ctx.gateway)
        ctx.gateway.createPayment = async (token, input) => {
            ctx.gateway.createPayment = createPayment
            ctx.gateway.sellers.delete(TEST_SELLER_TOKEN)
            await ctx.connectSeller(PRIMARY_STORE_ID, { accessToken: 'APP_USR-renovado' })
            return createPayment(token, input)
        }
        expectSuccess(await place(), 201)
        assert.equal((await current()).status, 'CONNECTED')
    })

    it('token vencido e sem renovação: a loja precisa conectar de novo', async () => {
        await ctx.connectSeller(PRIMARY_STORE_ID, { refreshToken: 'TG-ja-usado', days: 1 })
        ctx.gateway.sellers.clear()
        expectError(await place(), 503, ErrorCode.PAYMENT_UNAVAILABLE)
        assert.equal((await current()).status, 'RECONNECT')

        const lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
        const res = await ctx.request('GET', `/api/stores/${PRIMARY_STORE_ID}/payment-account`, { token: lojista.accessToken })
        assert.equal(expectSuccess<{ account: AccountBody }>(res, 200).account.status, 'RECONNECT')
    })
})

describe('TokenCipher', () => {
    const secret = 'uma-chave-de-teste-com-mais-de-32-caracteres'

    it('abre o que cifrou, e cada vez sai diferente', () => {
        const cipher = new TokenCipher(secret)
        const encrypted = cipher.encrypt('APP_USR-segredo', 'loja:conta')
        assert.equal(new TokenCipher(secret).decrypt(encrypted, 'loja:conta'), 'APP_USR-segredo')
        assert.notEqual(cipher.encrypt('APP_USR-segredo', 'loja:conta'), encrypted)
        assert.ok(!encrypted.includes('APP_USR'))
    })

    it('não abre com outra chave, em outra loja, nem alterado', () => {
        const cipher = new TokenCipher(secret)
        const encrypted = cipher.encrypt('APP_USR-segredo', 'loja:conta')
        assert.throws(() => new TokenCipher(`${secret}!`).decrypt(encrypted, 'loja:conta'))
        assert.throws(() => cipher.decrypt(encrypted, 'outra-loja:conta'))
        const bytes = Buffer.from(encrypted.slice(3), 'base64url')
        bytes[bytes.length - 1]! ^= 1
        assert.throws(() => cipher.decrypt(`v1.${bytes.toString('base64url')}`, 'loja:conta'))
        assert.throws(() => cipher.decrypt('texto puro', 'loja:conta'))
    })
})

describe('ConnectStateSigner', () => {
    it('devolve a loja e a pessoa até o prazo; outra chave não vale', () => {
        const now = new Date('2026-12-12T12:00:00Z')
        const signer = new ConnectStateSigner('a'.repeat(32))
        const state = signer.sign({ storeId: 'loja', userId: 'pessoa' }, now)
        assert.deepEqual(signer.verify(state, now), { storeId: 'loja', userId: 'pessoa' })
        assert.equal(signer.verify(state, new Date(now.getTime() + 1)), null)
        assert.equal(new ConnectStateSigner('b'.repeat(32)).verify(state, now), null)
    })
})

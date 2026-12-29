import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product } from '../src/generated/prisma/client.js'
import { GatewayError } from '../src/types/payment.js'
import {
    MINUTE_MS,
    TEST_CHECK_SECRET,
    TEST_WEBHOOK_SECRET,
    expectError,
    expectSuccess,
    startTestApp,
    type ApiResponse,
    type Session,
    type TestContext,
} from './support/testApp.js'
import { TEST_SELLER_ID, TEST_SELLER_TOKEN } from './support/fakePaymentGateway.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'

interface PaymentBody {
    status: string
    message: string | null
    expiresAt: string | null
    refundedAt: string | null
    pix: { qrCode: string; qrCodeBase64: string | null; ticketUrl: string | null } | null
}

interface OrderBody {
    id: string
    status: string
    paymentMethod: string
    total: number
    paidAt: string | null
    payment: PaymentBody | null
    statusHistory: { status: string; actorRole: string | null; note: string }[]
}

type Login = Session & { record: { id: string; name: string; email: string } }

const DAY_MS = 24 * 60 * MINUTE_MS

// o que o Card Payment Brick devolve no navegador (token de teste)
const CARD = { token: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', paymentMethodId: 'visa', installments: 1 }

let ctx: TestContext
let adminToken: string
let customer: Login
let partner: Login
let addressId: string
let banana: Product
// conta do Mercado Pago da loja
let accountId: string

beforeEach(async () => {
    ctx = await startTestApp()
    await setUp()
})

afterEach(async () => {
    await ctx.close()
})

async function setUp(): Promise<void> {
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
    accountId = await ctx.connectSeller()
    customer = await ctx.loginAs(UserRole.CLIENTE, { name: 'Ana Cliente' })
    partner = await ctx.loginAs(UserRole.ENTREGADOR)
    await ctx.repos.users.setAvailability(partner.record.id, true)
    const res = await ctx.request('POST', '/api/addresses', {
        token: customer.accessToken,
        body: { label: 'Casa', address: 'Rua das Flores, 120', city: 'Mucuri', state: 'BA', zip: '45930-000', lat: -18.0878, lng: -39.5525 },
    })
    addressId = expectSuccess<{ address: { id: string } }>(res, 201).address.id
    banana = await ctx.repos.products.create({
        storeId: PRIMARY_STORE_ID,
        name: 'Banana Prata',
        description: '',
        priceCents: 690,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/banana.jpg',
        unit: 'un',
        isAvailable: true,
        isOrganic: false,
        isActive: true,
        searchText: 'banana prata',
    })
}

// ---- ajudantes ----

const orderRequest = (body: Record<string, unknown> = {}): Promise<ApiResponse> =>
    ctx.request('POST', '/api/orders', {
        token: customer.accessToken,
        body: { items: [{ productId: banana.id, quantity: 2 }], addressId, paymentMethod: 'PIX', ...body },
    })

const orderOf = (res: ApiResponse, status = 200): OrderBody => expectSuccess<{ order: OrderBody }>(res, status).order

const placePix = async (): Promise<OrderBody> => orderOf(await orderRequest(), 201)

const placeCard = async (card: Record<string, unknown> = {}): Promise<OrderBody> =>
    orderOf(await orderRequest({ paymentMethod: 'CARD_ONLINE', card: { ...CARD, ...card } }), 201)

const getOrder = async (id: string, token = customer.accessToken): Promise<OrderBody> =>
    orderOf(await ctx.request('GET', `/api/orders/${id}`, { token }))

const post = (path: string, token: string, body?: unknown) => ctx.request('POST', path, { token, body })

const adminList = async (): Promise<string[]> => {
    const res = await ctx.request('GET', '/api/orders', { token: adminToken })
    return expectSuccess<{ items: OrderBody[] }>(res, 200).items.map((order) => order.id)
}

const lastEvent = (order: OrderBody) => {
    const event = order.statusHistory[order.statusHistory.length - 1]
    return event && { status: event.status, actorRole: event.actorRole, note: event.note }
}

// avança o relógio; o token de acesso (15 min) vence junto, então entra de novo
async function passMinutes(minutes: number): Promise<void> {
    ctx.clock.advance(minutes * MINUTE_MS)
    customer = { ...customer, ...(await ctx.login(customer.record.email)) }
}

// além do prazo do Pix
const passTheDeadline = () => passMinutes(32)

// aviso do Mercado Pago, assinado como a documentação descreve: data.id em
// minúsculas e ts em milissegundos
function webhook(
    dataId: string,
    { type = 'payment', secret = TEST_WEBHOOK_SECRET, ageMs = 0, sellerId = Number(TEST_SELLER_ID) } = {}
) {
    const ts = ctx.clock.now().getTime() - ageMs
    const requestId = 'req-123'
    const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`
    const v1 = createHmac('sha256', secret).update(manifest).digest('hex')
    return ctx.request('POST', `/api/payments/webhook?data.id=${dataId}&type=${type}`, {
        body: { type, action: 'payment.updated', user_id: sellerId, data: { id: dataId } },
        headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': requestId },
    })
}

// ---- testes ----

describe('GET /api/payments/config', () => {
    const configOf = async (storeId?: string) => {
        const res = await ctx.request('GET', `/api/payments/config${storeId ? `?storeId=${storeId}` : ''}`)
        return expectSuccess<{ payments: { enabled: boolean; publicKey: string | null } }>(res, 200).payments
    }

    it('loja com a conta conectada: mostra a chave pública da plataforma', async () => {
        assert.deepEqual(await configOf(PRIMARY_STORE_ID), {
            enabled: true,
            publicKey: 'TEST-public-key',
            pixExpirationMinutes: 30,
            cardMaxInstallments: 1,
        })
    })

    it('loja sem conta conectada só recebe na entrega', async () => {
        const other = ctx.repos.store.add({ slug: 'sem-conta', name: 'Sem Conta' })
        assert.deepEqual(
            [await configOf(other.id), await configOf(), await configOf('nao-existe')].map((config) => config.enabled),
            [false, false, false]
        )

        await ctx.repos.paymentAccounts.disconnect(PRIMARY_STORE_ID)
        const config = await configOf(PRIMARY_STORE_ID)
        assert.equal(config.enabled, false)
        assert.equal(config.publicKey, null)
        const res = await orderRequest()
        assert.match(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.paymentMethod ?? '', /indisponível/)
        assert.equal(ctx.gateway.calls.length, 0)
    })

    it('sem credenciais da plataforma, o pagamento online fica desligado e o pedido online é recusado', async () => {
        await ctx.close()
        ctx = await startTestApp({ payments: { mercadoPago: null } })
        await setUp()

        const config = await configOf(PRIMARY_STORE_ID)
        assert.equal(config.enabled, false)
        assert.equal(config.publicKey, null)

        const res = await orderRequest()
        assert.match(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.paymentMethod ?? '', /indisponível/)
    })
})

describe('divisão do pagamento', () => {
    it('a cobrança entra na conta da loja, e só a taxa de R$ 0,99 vai para a plataforma', async () => {
        const order = await placePix()
        const sent = ctx.gateway.created[0]
        assert.equal(sent?.applicationFeeCents, 99)
        assert.equal(sent?.amountCents, Math.round(order.total * 100))
        assert.equal(ctx.gateway.sellerOf(ctx.gateway.lastPaymentId()), TEST_SELLER_ID)

        const payment = (await ctx.repos.orders.findById(order.id))?.payment
        assert.equal(payment?.accountId, accountId)
        assert.equal(payment?.applicationFeeCents, 99)
    })

    it('cada loja recebe na própria conta, inclusive no aviso do Mercado Pago', async () => {
        const other = ctx.repos.store.add({ slug: 'acai', name: 'Açaí' })
        await ctx.connectSeller(other.id, { sellerId: '700200', accessToken: 'APP_USR-token-do-acai' })
        const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, rating: _rating, reviewCount: _count, ...data } = banana
        const acai = await ctx.repos.products.create({ ...data, storeId: other.id, name: 'Açaí 500 ml' })

        const order = orderOf(await orderRequest({ items: [{ productId: acai.id, quantity: 1 }] }), 201)
        const remoteId = ctx.gateway.lastPaymentId()
        assert.equal(ctx.gateway.sellerOf(remoteId), '700200')
        ctx.gateway.pay(remoteId)
        expectSuccess(await webhook(remoteId, { sellerId: 700200 }), 200)
        assert.equal((await getOrder(order.id)).payment?.status, 'APPROVED')
    })

    it('a loja trocou de conta: o estorno sai da conta que recebeu', async () => {
        const order = await placeCard()
        const remoteId = ctx.gateway.lastPaymentId()
        await ctx.connectSeller(PRIMARY_STORE_ID, { sellerId: '700300', accessToken: 'APP_USR-conta-nova' })

        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, adminToken, { reason: 'Sem entregador' }))
        assert.equal(cancelled.payment?.status, 'REFUNDED')
        assert.equal(ctx.gateway.sellerOf(remoteId), TEST_SELLER_ID)
    })

    it('acesso revogado no Mercado Pago: nada é cobrado e a loja deixa de oferecer pagamento online', async () => {
        ctx.gateway.sellers.clear()
        const res = await orderRequest({ paymentMethod: 'CARD_ONLINE', card: CARD })
        // a culpa não é do cartão
        assert.match(expectError(res, 503, ErrorCode.PAYMENT_UNAVAILABLE).message, /Nenhum valor foi cobrado/)

        const config = await ctx.request('GET', `/api/payments/config?storeId=${PRIMARY_STORE_ID}`)
        assert.equal(expectSuccess<{ payments: { enabled: boolean } }>(config, 200).payments.enabled, false)
        assert.equal((await ctx.repos.paymentAccounts.findById(accountId))?.status, 'RECONNECT')
    })
})

describe('Pix', () => {
    it('gera o QR Code e o pedido espera o pagamento, fora da lista da loja', async () => {
        const order = await placePix()
        assert.equal(order.status, 'AWAITING_PAYMENT')
        assert.equal(order.paidAt, null)
        assert.equal(order.payment?.status, 'PENDING')
        assert.equal(order.payment?.pix?.qrCode, '00020126PIX1000001')
        assert.equal(order.payment?.expiresAt, new Date(ctx.clock.now().getTime() + 30 * MINUTE_MS).toISOString())

        const sent = ctx.gateway.created[0]
        assert.equal(sent?.externalReference, order.id)
        assert.equal(sent?.amountCents, Math.round(order.total * 100))
        // um minuto a mais que o prazo do cliente: o Mercado Pago recusa menos de 30
        assert.deepEqual(sent?.method, { kind: 'pix', expiresAt: new Date(ctx.clock.now().getTime() + 31 * MINUTE_MS) })
        assert.equal(sent?.payer.email, customer.record.email)
        assert.equal(sent?.idempotencyKey, `${order.id}-create`)

        assert.deepEqual(await adminList(), [])
        // a loja abre pelo id, mas o QR Code é só do cliente
        assert.equal((await getOrder(order.id, adminToken)).payment?.pix, null)
        // e não confirma um pedido sem pagamento
        expectError(await post(`/api/orders/${order.id}/confirm`, adminToken), 409, ErrorCode.ORDER_STATUS_CONFLICT)
    })

    it('pago, vai para a loja: o cliente vê ao abrir o pedido, sem esperar o webhook', async () => {
        const order = await placePix()
        ctx.gateway.pay(ctx.gateway.lastPaymentId())

        // consulta no máximo a cada 5 s
        const calls = ctx.gateway.calls.length
        assert.equal((await getOrder(order.id)).status, 'AWAITING_PAYMENT')
        assert.equal(ctx.gateway.calls.length, calls)

        ctx.clock.advance(6_000)
        const paid = await getOrder(order.id)
        assert.equal(paid.status, 'PENDING')
        assert.equal(paid.paidAt, ctx.clock.now().toISOString())
        assert.equal(paid.payment?.status, 'APPROVED')
        assert.equal(paid.payment?.pix, null)
        assert.deepEqual(lastEvent(paid), { status: 'PENDING', actorRole: null, note: 'Pagamento aprovado.' })
        assert.deepEqual(await adminList(), [order.id])
    })

    it('vencido, cancela a cobrança e o pedido', async () => {
        const order = await placePix()
        await passTheDeadline()

        const expired = await getOrder(order.id)
        assert.equal(expired.status, 'CANCELLED')
        assert.equal(expired.payment?.status, 'EXPIRED')
        assert.deepEqual(lastEvent(expired), { status: 'CANCELLED', actorRole: null, note: 'Pix não pago no prazo.' })
        assert.ok(ctx.gateway.calls.includes(`cancel:${ctx.gateway.lastPaymentId()}`))
        assert.equal(ctx.gateway.read(ctx.gateway.lastPaymentId()).status, 'cancelled')
    })

    it('pago no último segundo: vale o pagamento, não o prazo', async () => {
        const order = await placePix()
        ctx.gateway.pay(ctx.gateway.lastPaymentId())
        await passTheDeadline()

        const paid = await getOrder(order.id)
        assert.equal(paid.status, 'PENDING')
        assert.equal(paid.payment?.status, 'APPROVED')
    })

    it('o cliente cancela antes de pagar: a cobrança é cancelada, sem estorno', async () => {
        const order = await placePix()
        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, customer.accessToken, {}))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal(cancelled.payment?.status, 'CANCELLED')
        const id = ctx.gateway.lastPaymentId()
        assert.ok(ctx.gateway.calls.includes(`cancel:${id}`))
        assert.ok(!ctx.gateway.calls.includes(`refund:${id}`))
    })

    it('cancelado no instante em que foi pago: vira pago e é estornado', async () => {
        const order = await placePix()
        ctx.gateway.pay(ctx.gateway.lastPaymentId())

        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, customer.accessToken, {}))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal(cancelled.payment?.status, 'REFUNDED')
        assert.equal(cancelled.payment?.refundedAt, ctx.clock.now().toISOString())
        assert.equal(ctx.gateway.read(ctx.gateway.lastPaymentId()).statusDetail, 'refunded')
    })

    it('o Mercado Pago fora do ar no cancelamento: nada muda e o cliente tenta de novo', async () => {
        const order = await placePix()
        ctx.gateway.willFail('cancel', new GatewayError('sem resposta', 0, 'network_error'))
        expectError(await post(`/api/orders/${order.id}/cancel`, customer.accessToken, {}), 503, ErrorCode.PAYMENT_UNAVAILABLE)
        assert.equal((await getOrder(order.id)).status, 'AWAITING_PAYMENT')
    })
})

describe('cartão de crédito online', () => {
    it('aprovado: o pedido já chega pago à loja', async () => {
        const order = await placeCard({
            payerEmail: 'Titular@Exemplo.com',
            identificationType: 'CPF',
            identificationNumber: '12345678909',
        })
        assert.equal(order.status, 'PENDING')
        assert.notEqual(order.paidAt, null)
        assert.equal(order.payment?.status, 'APPROVED')
        assert.equal(order.payment?.pix, null)
        assert.deepEqual(await adminList(), [order.id])

        const sent = ctx.gateway.created[0]
        assert.deepEqual(sent?.method, { kind: 'card', token: CARD.token, paymentMethodId: 'visa', installments: 1 })
        assert.equal(sent?.payer.email, 'titular@exemplo.com')
        assert.deepEqual(sent?.payer.identification, { type: 'CPF', number: '12345678909' })
    })

    it('recusado: 402 com o motivo e pedido cancelado', async () => {
        ctx.gateway.willCreate({ status: 'rejected', statusDetail: 'cc_rejected_insufficient_amount' })
        const res = await orderRequest({ paymentMethod: 'CARD_ONLINE', card: CARD })
        const error = expectError(res, 402, ErrorCode.PAYMENT_REJECTED)
        assert.equal(error.message, 'Saldo ou limite insuficiente. Tente outro cartão.')
        const orderId = error.details?.orderId ?? ''

        const order = await getOrder(orderId)
        assert.equal(order.status, 'CANCELLED')
        assert.equal(order.payment?.status, 'REJECTED')
        assert.equal(order.payment?.message, 'Saldo ou limite insuficiente. Tente outro cartão.')
        assert.deepEqual(await adminList(), [])
    })

    it('em análise: espera o Mercado Pago, fora da lista da loja', async () => {
        ctx.gateway.willCreate({ status: 'in_process', statusDetail: 'pending_contingency' })
        const order = await placeCard()
        assert.equal(order.status, 'AWAITING_PAYMENT')
        assert.equal(order.payment?.expiresAt, null)
        assert.deepEqual(await adminList(), [])

        ctx.gateway.pay(ctx.gateway.lastPaymentId())
        ctx.clock.advance(6_000)
        assert.equal((await getOrder(order.id)).status, 'PENDING')
    })

    it('valida os dados do cartão', async () => {
        const missing = await orderRequest({ paymentMethod: 'CARD_ONLINE' })
        assert.match(expectError(missing, 400, ErrorCode.VALIDATION_ERROR).details?.card ?? '', /dados do cartão/)

        const notCard = await orderRequest({ paymentMethod: 'CASH', card: CARD })
        assert.match(expectError(notCard, 400, ErrorCode.VALIDATION_ERROR).details?.card ?? '', /cartão de crédito online/)

        const bad = await orderRequest({ paymentMethod: 'CARD_ONLINE', card: { ...CARD, token: '123', number: '4111' } })
        const details = expectError(bad, 400, ErrorCode.VALIDATION_ERROR).details ?? {}
        assert.equal(details['card.token'], 'Token do cartão inválido.')
        // o número do cartão nunca é aceito pela API
        assert.equal(details['card.number'], 'Campo não permitido.')

        const doc = await orderRequest({ paymentMethod: 'CARD_ONLINE', card: { ...CARD, identificationType: 'CPF' } })
        assert.match(
            expectError(doc, 400, ErrorCode.VALIDATION_ERROR).details?.['card.identificationNumber'] ?? '',
            /juntos/
        )

        const installments = await orderRequest({ paymentMethod: 'CARD_ONLINE', card: { ...CARD, installments: 3 } })
        assert.equal(
            expectError(installments, 400, ErrorCode.VALIDATION_ERROR).details?.['card.installments'],
            'Só pagamento à vista.'
        )
        assert.equal(ctx.gateway.calls.length, 0)
    })
})

describe('falhas do Mercado Pago ao criar a cobrança', () => {
    it('sem resposta uma vez: tenta de novo com a mesma chave', async () => {
        ctx.gateway.willCreate(new GatewayError('sem resposta', 0, 'network_error'))
        const order = await placePix()
        assert.equal(order.status, 'AWAITING_PAYMENT')
        assert.deepEqual(ctx.gateway.calls, ['create', 'create'])
        assert.equal(ctx.gateway.created[0]?.idempotencyKey, ctx.gateway.created[1]?.idempotencyKey)
    })

    it('erro do Mercado Pago: 503, nada cobrado e pedido cancelado', async () => {
        ctx.gateway.willCreate(new GatewayError('payer inválido', 400, 'invalid_payer'))
        expectError(await orderRequest(), 503, ErrorCode.PAYMENT_UNAVAILABLE)
        const res = await ctx.request('GET', '/api/orders/mine', { token: customer.accessToken })
        const [order] = expectSuccess<{ items: OrderBody[] }>(res, 200).items
        assert.equal(order?.status, 'CANCELLED')
        assert.equal(order?.payment?.status, 'REJECTED')
    })
})

describe('estorno', () => {
    it('pedido pago cancelado pela loja: estorno total automático', async () => {
        const order = await placeCard()
        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, adminToken, { reason: 'Sem entregador' }))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal(cancelled.payment?.status, 'REFUNDED')
        assert.ok(ctx.gateway.calls.includes(`refund:${ctx.gateway.lastPaymentId()}`))
    })

    it('estorno que falha fica marcado, e a loja tenta de novo', async () => {
        const order = await placeCard()
        ctx.gateway.willFail('refund', new GatewayError('fora do ar', 500, 'http_500'))
        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, customer.accessToken, {}))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal(cancelled.payment?.status, 'REFUND_FAILED')

        expectError(await post(`/api/orders/${order.id}/refund`, customer.accessToken), 403, ErrorCode.FORBIDDEN)
        const refunded = orderOf(await post(`/api/orders/${order.id}/refund`, adminToken))
        assert.equal(refunded.payment?.status, 'REFUNDED')

        // nada mais a estornar
        expectError(await post(`/api/orders/${order.id}/refund`, adminToken), 400, ErrorCode.INVALID_OPERATION)
    })

    it('a loja sem saldo tenta de novo depois; outra loja não mexe', async () => {
        const order = await placeCard()
        ctx.gateway.willFail('refund', new GatewayError('sem saldo', 400, 'insufficient_funds'))
        orderOf(await post(`/api/orders/${order.id}/cancel`, adminToken, { reason: 'Sem entregador' }))

        const other = ctx.repos.store.add({ slug: 'outra', name: 'Outra' })
        const stranger = await ctx.loginAs(UserRole.LOJISTA, { storeId: other.id })
        expectError(await post(`/api/orders/${order.id}/refund`, stranger.accessToken), 404, ErrorCode.NOT_FOUND)

        const lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
        ctx.gateway.willFail('refund', new GatewayError('sem saldo', 400, 'insufficient_funds'))
        const refused = await post(`/api/orders/${order.id}/refund`, lojista.accessToken)
        assert.match(expectError(refused, 503, ErrorCode.PAYMENT_UNAVAILABLE).message, /saldo/)
        const refunded = orderOf(await post(`/api/orders/${order.id}/refund`, lojista.accessToken))
        assert.equal(refunded.payment?.status, 'REFUNDED')
    })

    it('estorno que o Mercado Pago ainda processa: fica pendente até o aviso', async () => {
        const order = await placeCard()
        ctx.gateway.refundProcessing = true
        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, customer.accessToken, {}))
        assert.equal(cancelled.payment?.status, 'REFUND_FAILED')

        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.set(remoteId, 'refunded', 'refunded')
        expectSuccess(await webhook(remoteId), 200)
        assert.equal((await getOrder(order.id)).payment?.status, 'REFUNDED')
    })

    it('a loja já tinha estornado pelo Mercado Pago: cancelar não estorna de novo nem dá erro', async () => {
        const order = await placeCard()
        ctx.gateway.set(ctx.gateway.lastPaymentId(), 'refunded', 'refunded')
        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, adminToken, { reason: 'Sem entregador' }))
        assert.equal(cancelled.payment?.status, 'REFUNDED')
    })

    it('estorno parcial feito pela loja no Mercado Pago não cancela nem estorna o pedido', async () => {
        const order = await placeCard()
        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.set(remoteId, 'approved', 'partially_refunded')
        expectSuccess(await webhook(remoteId), 200)
        const current = await getOrder(order.id)
        assert.equal(current.status, 'PENDING')
        assert.equal(current.payment?.status, 'APPROVED')
    })

    it('disputa aberta num Pix antigo não mexe no pedido pago', async () => {
        const order = await placePix()
        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.pay(remoteId)
        expectSuccess(await webhook(remoteId), 200)
        await passTheDeadline()
        ctx.gateway.set(remoteId, 'in_mediation', 'pending')
        expectSuccess(await webhook(remoteId), 200)
        const current = await getOrder(order.id)
        assert.equal(current.status, 'PENDING')
        assert.equal(current.payment?.status, 'APPROVED')
        assert.ok(!ctx.gateway.calls.includes(`cancel:${remoteId}`))
    })

    it('pago e devolvido antes de chegar à loja: o pedido é cancelado', async () => {
        const order = await placePix()
        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.set(remoteId, 'refunded', 'refunded')
        expectSuccess(await webhook(remoteId), 200)
        const current = await getOrder(order.id)
        assert.equal(current.status, 'CANCELLED')
        assert.equal(current.payment?.status, 'REFUNDED')
    })

    it('pedido pago online e entregue mantém a data do pagamento', async () => {
        const order = await placeCard()
        orderOf(await post(`/api/orders/${order.id}/confirm`, adminToken))
        orderOf(await post(`/api/orders/${order.id}/assign`, adminToken, { partnerId: partner.record.id }))
        orderOf(await post(`/api/orders/${order.id}/pack`, partner.accessToken))
        orderOf(await post(`/api/orders/${order.id}/dispatch`, partner.accessToken))
        const code = (await ctx.repos.orders.findById(order.id))?.deliveryCode
        ctx.clock.advance(MINUTE_MS)
        const delivered = orderOf(await post(`/api/orders/${order.id}/deliver`, partner.accessToken, { code }))
        assert.equal(delivered.status, 'DELIVERED')
        assert.equal(delivered.paidAt, order.paidAt)
    })
})

// O dinheiro saiu do cliente, mas o pedido já estava cancelado quando o
// Mercado Pago avisou: o valor tem de voltar sozinho.
describe('cobrança aprovada depois de o pedido ser cancelado', () => {
    // o Mercado Pago cobra, mas a resposta não chega ao servidor
    function loseCreateResponses(beforeFailing: (remoteId: string) => Promise<void> = async () => {}): void {
        const create = ctx.gateway.createPayment.bind(ctx.gateway)
        ctx.gateway.createPayment = async (sellerToken, input) => {
            await beforeFailing((await create(sellerToken, input)).id)
            throw new GatewayError('sem resposta', 0, 'network_error')
        }
    }

    const placeCardInReview = async (): Promise<OrderBody> => {
        ctx.gateway.willCreate({ status: 'in_process', statusDetail: 'pending_contingency' })
        return placeCard()
    }

    const cancelByCustomer = (id: string) => post(`/api/orders/${id}/cancel`, customer.accessToken, {})

    const refundsOf = (remoteId: string) => ctx.gateway.calls.filter((call) => call === `refund:${remoteId}`).length

    it('a resposta da cobrança se perdeu: o aviso devolve o dinheiro, uma vez só', async () => {
        loseCreateResponses()
        const error = expectError(
            await orderRequest({ paymentMethod: 'CARD_ONLINE', card: CARD }),
            503,
            ErrorCode.PAYMENT_UNAVAILABLE
        )
        // não dá para prometer que nada foi cobrado
        assert.doesNotMatch(error.message, /nenhum valor|nada foi cobrado/i)
        assert.match(error.message, /volta automaticamente/)

        const remoteId = ctx.gateway.lastPaymentId()
        expectSuccess(await webhook(remoteId), 200)
        const res = await ctx.request('GET', '/api/orders/mine', { token: customer.accessToken })
        const [order] = expectSuccess<{ items: OrderBody[] }>(res, 200).items
        assert.equal(order?.status, 'CANCELLED')
        assert.equal(order?.payment?.status, 'REFUNDED')
        assert.equal(ctx.gateway.read(remoteId).statusDetail, 'refunded')

        // aviso repetido
        expectSuccess(await webhook(remoteId), 200)
        assert.equal(refundsOf(remoteId), 1)
        assert.deepEqual(await adminList(), [])
    })

    it('a resposta se perdeu, mas o aviso chegou antes: o pedido segue pago, sem erro para o cliente', async () => {
        loseCreateResponses(async (remoteId) => {
            expectSuccess(await webhook(remoteId), 200)
        })
        const order = await placeCard()
        assert.equal(order.status, 'PENDING')
        assert.equal(order.payment?.status, 'APPROVED')
        assert.equal(refundsOf(ctx.gateway.lastPaymentId()), 0)
        assert.deepEqual(await adminList(), [order.id])
    })

    it('sem resposta e depois erro na nova tentativa: não diz que o cartão foi recusado', async () => {
        const failures = [new GatewayError('sem resposta', 0, 'network_error'), new GatewayError('em uso', 409, 'conflict')]
        ctx.gateway.createPayment = async () => {
            throw failures.shift()
        }
        const res = await orderRequest({ paymentMethod: 'CARD_ONLINE', card: CARD })
        assert.match(expectError(res, 503, ErrorCode.PAYMENT_UNAVAILABLE).message, /volta automaticamente/)
        assert.equal(failures.length, 0)
    })

    it('cartão em análise cancelado pelo cliente e aprovado depois: estorna', async () => {
        const order = await placeCardInReview()
        const cancelled = orderOf(await cancelByCustomer(order.id))
        assert.equal(cancelled.payment?.status, 'CANCELLED')

        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.pay(remoteId)
        expectSuccess(await webhook(remoteId), 200)
        const refunded = await getOrder(order.id)
        assert.equal(refunded.status, 'CANCELLED')
        assert.equal(refunded.payment?.status, 'REFUNDED')
        assert.equal(refundsOf(remoteId), 1)
    })

    it('aprovado bem no meio do cancelamento: o pedido fica pago e, no novo pedido de cancelamento, estorna', async () => {
        const order = await placeCardInReview()
        const remoteId = ctx.gateway.lastPaymentId()
        // o cancelamento leu "em análise" e, antes de ele gravar, chega o aviso de aprovado
        const changeStatus = ctx.repos.orders.changeStatus.bind(ctx.repos.orders)
        ctx.repos.orders.changeStatus = async (change) => {
            ctx.repos.orders.changeStatus = changeStatus
            ctx.gateway.pay(remoteId)
            expectSuccess(await webhook(remoteId), 200)
            return changeStatus(change)
        }
        expectError(await cancelByCustomer(order.id), 409, ErrorCode.ORDER_STATUS_CONFLICT)
        assert.equal((await getOrder(order.id)).payment?.status, 'APPROVED')

        const cancelled = orderOf(await cancelByCustomer(order.id))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal(cancelled.payment?.status, 'REFUNDED')
    })

    it('cancelado enquanto o aviso de aprovado era processado: estorna', async () => {
        const order = await placeCardInReview()
        const remoteId = ctx.gateway.lastPaymentId()
        const changeStatus = ctx.repos.orders.changeStatus.bind(ctx.repos.orders)
        ctx.repos.orders.changeStatus = async (change) => {
            ctx.repos.orders.changeStatus = changeStatus
            // a consulta do cancelamento ainda vê o cartão em análise
            ctx.gateway.set(remoteId, 'in_process', 'pending_contingency')
            orderOf(await cancelByCustomer(order.id))
            ctx.gateway.pay(remoteId)
            return changeStatus(change)
        }
        ctx.gateway.pay(remoteId)
        expectSuccess(await webhook(remoteId), 200)

        const refunded = await getOrder(order.id)
        assert.equal(refunded.status, 'CANCELLED')
        assert.equal(refunded.payment?.status, 'REFUNDED')
    })

    it('se o estorno falhar, o pedido aparece no painel para tentar de novo', async () => {
        const order = await placeCardInReview()
        orderOf(await cancelByCustomer(order.id))
        assert.deepEqual(await adminList(), [])

        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.pay(remoteId)
        ctx.gateway.willFail('refund', new GatewayError('fora do ar', 500, 'http_500'))
        expectSuccess(await webhook(remoteId), 200)
        assert.equal((await getOrder(order.id)).payment?.status, 'REFUND_FAILED')
        assert.deepEqual(await adminList(), [order.id])

        const refunded = orderOf(await post(`/api/orders/${order.id}/refund`, adminToken))
        assert.equal(refunded.payment?.status, 'REFUNDED')
    })
})

describe('POST /api/payments/webhook', () => {
    it('aviso assinado: consulta o Mercado Pago e libera o pedido pago', async () => {
        const order = await placePix()
        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.pay(remoteId)

        expectSuccess(await webhook(remoteId), 200)
        const paid = await ctx.repos.orders.findById(order.id)
        assert.equal(paid?.status, 'PENDING')
        assert.equal(paid?.payment?.status, 'APPROVED')
    })

    it('recusa assinatura errada, aviso antigo ou sem assinatura, sem tocar no pedido', async () => {
        const order = await placePix()
        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.pay(remoteId)

        expectError(await webhook(remoteId, { secret: 'outro-segredo' }), 401, ErrorCode.WEBHOOK_SIGNATURE_INVALID)
        expectError(await webhook(remoteId, { ageMs: 8 * DAY_MS }), 401, ErrorCode.WEBHOOK_SIGNATURE_INVALID)
        const unsigned = await ctx.request('POST', `/api/payments/webhook?data.id=${remoteId}&type=payment`, {
            body: { type: 'payment', data: { id: remoteId } },
        })
        expectError(unsigned, 401, ErrorCode.WEBHOOK_SIGNATURE_INVALID)
        assert.equal((await ctx.repos.orders.findById(order.id))?.status, 'AWAITING_PAYMENT')
    })

    it('aceita o aviso reenviado horas depois, com a assinatura original', async () => {
        const order = await placePix()
        const remoteId = ctx.gateway.lastPaymentId()
        ctx.gateway.pay(remoteId)

        expectSuccess(await webhook(remoteId, { ageMs: 6 * 60 * MINUTE_MS }), 200)
        assert.equal((await ctx.repos.orders.findById(order.id))?.status, 'PENDING')
    })

    it('outros tópicos recebem 200 e são ignorados', async () => {
        await placePix()
        const calls = ctx.gateway.calls.length
        expectSuccess(await webhook('123456', { type: 'order' }), 200)
        assert.equal(ctx.gateway.calls.length, calls)
    })

    it('pagamento desconhecido (o simulador do Mercado Pago) recebe 200 e não muda nada', async () => {
        const order = await placePix()
        expectSuccess(await webhook('123456'), 200)
        expectSuccess(await webhook('123456', { sellerId: 44444 }), 200)
        assert.equal((await getOrder(order.id)).status, 'AWAITING_PAYMENT')
    })

    it('cobrança que o próprio vendedor criou com a referência do pedido não paga o pedido', async () => {
        ctx.gateway.willCreate(new GatewayError('payer inválido', 400, 'invalid_payer'))
        expectError(await orderRequest(), 503, ErrorCode.PAYMENT_UNAVAILABLE)
        const res = await ctx.request('GET', '/api/orders/mine', { token: customer.accessToken })
        const [order] = expectSuccess<{ items: OrderBody[] }>(res, 200).items
        const sent = ctx.gateway.created[0]!

        // R$ 0,01 na conta certa, e o valor certo em outra conta
        const cheap = await ctx.gateway.createPayment(TEST_SELLER_TOKEN, { ...sent, idempotencyKey: 'a', amountCents: 1 })
        ctx.gateway.sellers.set('APP_USR-outro', '999')
        const elsewhere = await ctx.gateway.createPayment('APP_USR-outro', { ...sent, idempotencyKey: 'b' })
        for (const { id } of [cheap, elsewhere]) {
            ctx.gateway.pay(id)
            expectSuccess(await webhook(id), 200)
            expectSuccess(await webhook(id, { sellerId: 999 }), 200)
        }
        const payment = (await ctx.repos.orders.findById(order!.id))?.payment
        assert.equal(payment?.providerPaymentId, null)
        assert.equal(payment?.status, 'REJECTED')
        assert.ok(!ctx.gateway.calls.some((call) => call.startsWith('refund')))
    })

    it('Mercado Pago fora do ar: 500, para ele reenviar depois', async () => {
        await placePix()
        ctx.gateway.willFail('get', new GatewayError('fora do ar', 503, 'http_503'))
        const res = await webhook(ctx.gateway.lastPaymentId())
        assert.equal(res.status, 500)
    })
})

// a tarefa agendada do Vercel
const runCheck = (secret: string | null = TEST_CHECK_SECRET) =>
    ctx.request('GET', '/api/payments/check', {
        headers: secret === null ? {} : { authorization: `Bearer ${secret}` },
    })

const checkedBy = async (res: Promise<ApiResponse>): Promise<number> =>
    expectSuccess<{ checked: number }>(await res, 200).checked

const restart = async (options: Parameters<typeof startTestApp>[0]): Promise<void> => {
    await ctx.close()
    ctx = await startTestApp(options)
    await setUp()
}

const statusOf = async (id: string) => (await ctx.repos.orders.findById(id))?.status

describe('GET /api/payments/check (tarefa agendada)', () => {
    it('Pix pago sem aviso e com a página fechada: o pedido chega à loja', async () => {
        const order = await placePix()
        ctx.gateway.pay(ctx.gateway.lastPaymentId())
        ctx.clock.advance(6 * MINUTE_MS)

        assert.equal(await checkedBy(runCheck()), 1)
        assert.deepEqual(await adminList(), [order.id])
        assert.equal((await getOrder(order.id)).payment?.status, 'APPROVED')

        // rodar de novo não muda nem avisa nada
        assert.equal(await checkedBy(runCheck()), 0)
    })

    it('Pix vencido que ninguém abriu: cancela a cobrança e o pedido', async () => {
        const order = await placePix()
        await passTheDeadline()

        assert.equal(await checkedBy(runCheck()), 1)
        assert.equal(await statusOf(order.id), 'CANCELLED')
        assert.equal(ctx.gateway.read(ctx.gateway.lastPaymentId()).status, 'cancelled')
    })

    it('não consulta de novo o que acabou de ser consultado', async () => {
        await placePix()
        assert.equal(await checkedBy(runCheck()), 0)
        ctx.clock.advance(6 * MINUTE_MS)
        assert.equal(await checkedBy(runCheck()), 1)
        assert.equal(await checkedBy(runCheck()), 0)
    })

    it('um pedido com falha vai para o fim da fila e não segura os outros', async () => {
        const failing = await placePix()
        const failingPayment = ctx.gateway.lastPaymentId()
        ctx.clock.advance(1000)
        const paid = await placePix()
        ctx.gateway.pay(ctx.gateway.lastPaymentId())
        await passMinutes(28)
        // ainda no prazo e recém-criado: fica fora da primeira conferência
        const newer = await placePix()
        const newerPayment = ctx.gateway.lastPaymentId()
        ctx.clock.advance(4 * MINUTE_MS)

        const silenced = mock.method(console, 'error', () => {})
        try {
            ctx.gateway.willFail('get', new GatewayError('fora do ar', 503, 'http_503'))
            assert.equal(await checkedBy(runCheck()), 2)
        } finally {
            silenced.mock.restore()
        }
        assert.equal(await statusOf(failing.id), 'AWAITING_PAYMENT')
        assert.equal(await statusOf(paid.id), 'PENDING')

        // na próxima, o pedido mais novo passa na frente do que falhou
        await passTheDeadline()
        const before = ctx.gateway.calls.length
        await runCheck()
        const reads = ctx.gateway.calls.slice(before).filter((call) => call.startsWith('get:'))
        assert.deepEqual(reads, [`get:${newerPayment}`, `get:${failingPayment}`])
        assert.equal(await statusOf(newer.id), 'CANCELLED')
        assert.equal(await statusOf(failing.id), 'CANCELLED')
    })

    it('com o Mercado Pago lento, para no tempo limite e deixa o resto para a próxima', async () => {
        for (let i = 0; i < 3; i++) await placePix()
        ctx.clock.advance(6 * MINUTE_MS)
        const read = ctx.gateway.getPayment.bind(ctx.gateway)
        const slow = mock.method(ctx.gateway, 'getPayment', async (token: string, id: string) => {
            ctx.clock.advance(40_000)
            return read(token, id)
        })
        assert.equal(await checkedBy(runCheck()), 2)
        slow.mock.restore()
        assert.equal(await checkedBy(runCheck()), 1)
    })

    it('sem a senha certa, 401, sem consultar nada', async () => {
        const order = await placePix()
        ctx.gateway.pay(ctx.gateway.lastPaymentId())
        ctx.clock.advance(6 * MINUTE_MS)
        for (const secret of [null, '', 'errada', `${TEST_CHECK_SECRET}x`]) {
            expectError(await runCheck(secret), 401, ErrorCode.UNAUTHENTICATED)
        }
        assert.equal(await statusOf(order.id), 'AWAITING_PAYMENT')
    })

    it('sem a senha configurada, a rota não existe nem para "Bearer null"', async () => {
        await restart({ payments: { checkSecret: null } })
        const logged = mock.method(console, 'error', () => {})
        try {
            for (const secret of [null, 'null', '']) expectError(await runCheck(secret), 404, ErrorCode.NOT_FOUND)
            assert.match(String(logged.mock.calls[0]?.arguments[0]), /Falta o CRON_SECRET/)
        } finally {
            logged.mock.restore()
        }
    })

    it('com o pagamento online desligado, responde sem acordar o banco', async () => {
        await ctx.close()
        ctx = await startTestApp({ payments: { mercadoPago: null } })
        const listed = mock.method(ctx.repos.orders, 'listPaymentsToCheck')
        assert.equal(await checkedBy(runCheck()), 0)
        assert.equal(listed.mock.callCount(), 0)
    })

    it('o vercel.json chama esta rota, com o método certo', async () => {
        const file = await readFile(new URL('../../vercel.json', import.meta.url), 'utf8')
        const { schedules } = JSON.parse(file) as { schedules: Record<string, { path: string; requestMethod: string }> }
        const { path, requestMethod } = schedules['payment-check'] ?? { path: '', requestMethod: '' }
        const res = await ctx.request(requestMethod, path, { headers: { authorization: `Bearer ${TEST_CHECK_SECRET}` } })
        assert.equal(await checkedBy(Promise.resolve(res)), 0)
    })
})

describe('limite de tentativas', () => {
    const refusedCard = () => {
        ctx.gateway.willCreate({ status: 'rejected', statusDetail: 'cc_rejected_other_reason' })
        return orderRequest({ paymentMethod: 'CARD_ONLINE', card: CARD })
    }

    it('cartões recusados demais: bloqueia só o cartão, sem abrir pedido nem cobrança', async () => {
        await restart({ rateLimit: { cardRefusalsPerUser: 2 } })
        for (let i = 0; i < 2; i++) expectError(await refusedCard(), 402, ErrorCode.PAYMENT_REJECTED)

        const charges = ctx.gateway.created.length
        const error = expectError(
            await orderRequest({ paymentMethod: 'CARD_ONLINE', card: CARD }),
            429,
            ErrorCode.CARD_ATTEMPTS_EXCEEDED
        )
        assert.match(error.message, /Pague com Pix ou na entrega/)
        assert.equal(ctx.gateway.created.length, charges)

        await placePix()
        orderOf(await orderRequest({ paymentMethod: 'CASH' }), 201)
    })

    it('cartão aprovado não conta', async () => {
        await restart({ rateLimit: { cardRefusalsPerUser: 2 } })
        expectError(await refusedCard(), 402, ErrorCode.PAYMENT_REJECTED)
        for (let i = 0; i < 3; i++) await placeCard()
        expectError(await refusedCard(), 402, ErrorCode.PAYMENT_REJECTED)
        expectError(await refusedCard(), 429, ErrorCode.CARD_ATTEMPTS_EXCEEDED)
    })

    it('contas diferentes no mesmo IP somam as recusas', async () => {
        await restart({ rateLimit: { cardRefusalsPerIp: 2 } })
        for (let i = 0; i < 2; i++) expectError(await refusedCard(), 402, ErrorCode.PAYMENT_REJECTED)

        const other = await ctx.loginAs(UserRole.CLIENTE)
        const res = await ctx.request('POST', '/api/addresses', {
            token: other.accessToken,
            body: { label: 'Casa', address: 'Rua B, 1', city: 'Mucuri', state: 'BA', zip: '45930-000', lat: -18.0878, lng: -39.5525 },
        })
        customer = other
        addressId = expectSuccess<{ address: { id: string } }>(res, 201).address.id
        expectError(await orderRequest({ paymentMethod: 'CARD_ONLINE', card: CARD }), 429, ErrorCode.CARD_ATTEMPTS_EXCEEDED)
        await placePix()
    })

    it('pedidos demais em pouco tempo: 429 em qualquer forma de pagamento', async () => {
        await restart({ rateLimit: { ordersMax: 2 } })
        await placePix()
        orderOf(await orderRequest({ paymentMethod: 'CASH' }), 201)
        const error = expectError(await orderRequest(), 429, ErrorCode.RATE_LIMITED)
        assert.equal(error.message, 'Muitos pedidos em pouco tempo. Espere alguns minutos e tente de novo.')
        assert.equal(ctx.gateway.created.length, 1)
    })
})

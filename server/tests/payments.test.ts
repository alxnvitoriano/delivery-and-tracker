import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product } from '../src/generated/prisma/client.js'
import { GatewayError } from '../src/types/payment.js'
import {
    MINUTE_MS,
    TEST_WEBHOOK_SECRET,
    expectError,
    expectSuccess,
    startTestApp,
    type ApiResponse,
    type Session,
    type TestContext,
} from './support/testApp.js'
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

beforeEach(async () => {
    ctx = await startTestApp()
    await setUp()
})

afterEach(async () => {
    await ctx.close()
})

async function setUp(): Promise<void> {
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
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

// avança o relógio além do Pix; o token de acesso (15 min) vence junto, então entra de novo
async function passTheDeadline(): Promise<void> {
    ctx.clock.advance(32 * MINUTE_MS)
    customer = { ...customer, ...(await ctx.login(customer.record.email)) }
}

// aviso do Mercado Pago, assinado como a documentação descreve: data.id em
// minúsculas e ts em milissegundos
function webhook(dataId: string, { type = 'order', secret = TEST_WEBHOOK_SECRET, ageMs = 0 } = {}) {
    const ts = ctx.clock.now().getTime() - ageMs
    const requestId = 'req-123'
    const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`
    const v1 = createHmac('sha256', secret).update(manifest).digest('hex')
    return ctx.request('POST', `/api/payments/webhook?data.id=${dataId}&type=${type}`, {
        body: { type, action: 'order.processed', data: { id: dataId } },
        headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': requestId },
    })
}

// ---- testes ----

describe('GET /api/payments/config', () => {
    it('mostra a chave pública quando o Mercado Pago está ligado', async () => {
        const res = await ctx.request('GET', '/api/payments/config')
        assert.deepEqual(expectSuccess<{ payments: unknown }>(res, 200).payments, {
            enabled: true,
            publicKey: 'TEST-public-key',
            pixExpirationMinutes: 30,
            cardMaxInstallments: 1,
        })
    })

    it('sem credenciais, o pagamento online fica desligado e o pedido online é recusado', async () => {
        await ctx.close()
        ctx = await startTestApp({ payments: { mercadoPago: null } })
        await setUp()

        const config = expectSuccess<{ payments: { enabled: boolean; publicKey: string | null } }>(
            await ctx.request('GET', '/api/payments/config'),
            200
        ).payments
        assert.equal(config.enabled, false)
        assert.equal(config.publicKey, null)

        const res = await orderRequest()
        assert.match(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.paymentMethod ?? '', /indisponível/)
    })
})

describe('Pix', () => {
    it('gera o QR Code e o pedido espera o pagamento, fora da lista da loja', async () => {
        const order = await placePix()
        assert.equal(order.status, 'AWAITING_PAYMENT')
        assert.equal(order.paidAt, null)
        assert.equal(order.payment?.status, 'PENDING')
        assert.equal(order.payment?.pix?.qrCode, '00020126PIXORD000001')
        assert.equal(order.payment?.expiresAt, new Date(ctx.clock.now().getTime() + 30 * MINUTE_MS).toISOString())

        const sent = ctx.gateway.created[0]
        assert.equal(sent?.externalReference, order.id)
        assert.equal(sent?.amountCents, Math.round(order.total * 100))
        assert.deepEqual(sent?.method, { kind: 'pix', expiresInMinutes: 30 })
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
        ctx.gateway.pay(ctx.gateway.lastOrderId())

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
        assert.ok(ctx.gateway.calls.includes(`cancel:${ctx.gateway.lastOrderId()}`))
        assert.equal(ctx.gateway.get(ctx.gateway.lastOrderId()).status, 'canceled')
    })

    it('pago no último segundo: vale o pagamento, não o prazo', async () => {
        const order = await placePix()
        ctx.gateway.pay(ctx.gateway.lastOrderId())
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
        const id = ctx.gateway.lastOrderId()
        assert.ok(ctx.gateway.calls.includes(`cancel:${id}`))
        assert.ok(!ctx.gateway.calls.includes(`refund:${id}`))
    })

    it('cancelado no instante em que foi pago: vira pago e é estornado', async () => {
        const order = await placePix()
        ctx.gateway.pay(ctx.gateway.lastOrderId())

        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, customer.accessToken, {}))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal(cancelled.payment?.status, 'REFUNDED')
        assert.equal(cancelled.payment?.refundedAt, ctx.clock.now().toISOString())
        assert.equal(ctx.gateway.get(ctx.gateway.lastOrderId()).statusDetail, 'refunded')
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
        ctx.gateway.willCreate({ status: 'failed', statusDetail: 'card_insufficient_amount' })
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
        ctx.gateway.willCreate({ status: 'processing', statusDetail: 'in_process' })
        const order = await placeCard()
        assert.equal(order.status, 'AWAITING_PAYMENT')
        assert.equal(order.payment?.expiresAt, null)
        assert.deepEqual(await adminList(), [])

        ctx.gateway.pay(ctx.gateway.lastOrderId())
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
        assert.ok(ctx.gateway.calls.includes(`refund:${ctx.gateway.lastOrderId()}`))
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
        const create = ctx.gateway.createOrder.bind(ctx.gateway)
        ctx.gateway.createOrder = async (input) => {
            await beforeFailing((await create(input)).id)
            throw new GatewayError('sem resposta', 0, 'network_error')
        }
    }

    const placeCardInReview = async (): Promise<OrderBody> => {
        ctx.gateway.willCreate({ status: 'processing', statusDetail: 'in_process' })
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

        const remoteId = ctx.gateway.lastOrderId()
        expectSuccess(await webhook(remoteId), 200)
        const res = await ctx.request('GET', '/api/orders/mine', { token: customer.accessToken })
        const [order] = expectSuccess<{ items: OrderBody[] }>(res, 200).items
        assert.equal(order?.status, 'CANCELLED')
        assert.equal(order?.payment?.status, 'REFUNDED')
        assert.equal(ctx.gateway.get(remoteId).statusDetail, 'refunded')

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
        assert.equal(refundsOf(ctx.gateway.lastOrderId()), 0)
        assert.deepEqual(await adminList(), [order.id])
    })

    it('sem resposta e depois erro na nova tentativa: não diz que o cartão foi recusado', async () => {
        const failures = [new GatewayError('sem resposta', 0, 'network_error'), new GatewayError('em uso', 409, 'conflict')]
        ctx.gateway.createOrder = async () => {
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

        const remoteId = ctx.gateway.lastOrderId()
        ctx.gateway.pay(remoteId)
        expectSuccess(await webhook(remoteId), 200)
        const refunded = await getOrder(order.id)
        assert.equal(refunded.status, 'CANCELLED')
        assert.equal(refunded.payment?.status, 'REFUNDED')
        assert.equal(refundsOf(remoteId), 1)
    })

    it('aprovado bem no meio do cancelamento: o pedido fica pago e, no novo pedido de cancelamento, estorna', async () => {
        const order = await placeCardInReview()
        const remoteId = ctx.gateway.lastOrderId()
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
        const remoteId = ctx.gateway.lastOrderId()
        const changeStatus = ctx.repos.orders.changeStatus.bind(ctx.repos.orders)
        ctx.repos.orders.changeStatus = async (change) => {
            ctx.repos.orders.changeStatus = changeStatus
            // a consulta do cancelamento ainda vê o cartão em análise
            ctx.gateway.set(remoteId, 'processing', 'in_process')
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

        const remoteId = ctx.gateway.lastOrderId()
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
        const remoteId = ctx.gateway.lastOrderId()
        ctx.gateway.pay(remoteId)

        expectSuccess(await webhook(remoteId), 200)
        const paid = await ctx.repos.orders.findById(order.id)
        assert.equal(paid?.status, 'PENDING')
        assert.equal(paid?.payment?.status, 'APPROVED')
    })

    it('recusa assinatura errada, aviso antigo ou sem assinatura, sem tocar no pedido', async () => {
        const order = await placePix()
        const remoteId = ctx.gateway.lastOrderId()
        ctx.gateway.pay(remoteId)

        expectError(await webhook(remoteId, { secret: 'outro-segredo' }), 401, ErrorCode.WEBHOOK_SIGNATURE_INVALID)
        expectError(await webhook(remoteId, { ageMs: 8 * DAY_MS }), 401, ErrorCode.WEBHOOK_SIGNATURE_INVALID)
        const unsigned = await ctx.request('POST', `/api/payments/webhook?data.id=${remoteId}&type=order`, {
            body: { type: 'order', data: { id: remoteId } },
        })
        expectError(unsigned, 401, ErrorCode.WEBHOOK_SIGNATURE_INVALID)
        assert.equal((await ctx.repos.orders.findById(order.id))?.status, 'AWAITING_PAYMENT')
    })

    it('aceita o aviso reenviado horas depois, com a assinatura original', async () => {
        const order = await placePix()
        const remoteId = ctx.gateway.lastOrderId()
        ctx.gateway.pay(remoteId)

        expectSuccess(await webhook(remoteId, { ageMs: 6 * 60 * MINUTE_MS }), 200)
        assert.equal((await ctx.repos.orders.findById(order.id))?.status, 'PENDING')
    })

    it('outros tópicos recebem 200 e são ignorados', async () => {
        await placePix()
        const calls = ctx.gateway.calls.length
        expectSuccess(await webhook('123456', { type: 'payment' }), 200)
        assert.equal(ctx.gateway.calls.length, calls)
    })

    it('Mercado Pago fora do ar: 500, para ele reenviar depois', async () => {
        await placePix()
        ctx.gateway.willFail('get', new GatewayError('fora do ar', 503, 'http_503'))
        const res = await webhook(ctx.gateway.lastOrderId())
        assert.equal(res.status, 500)
    })
})

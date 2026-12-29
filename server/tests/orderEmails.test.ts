import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import type { Product } from '../src/generated/prisma/client.js'
import type { OrderUpdateMail } from '../src/services/MailService.js'
import { GatewayError } from '../src/types/payment.js'
import { MINUTE_MS, expectSuccess, startTestApp, type ApiResponse, type Session, type TestContext } from './support/testApp.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'

interface OrderBody {
    id: string
    status: string
    deliveryCode: string | null
    payment: { status: string } | null
}

type Login = Session & { record: { id: string; name: string; email: string } }

const CARD = { token: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6', paymentMethodId: 'visa', installments: 1 }

let ctx: TestContext
let adminToken: string
let customer: Login
let partner: Login
let addressId: string
let banana: Product

beforeEach(async () => {
    ctx = await startTestApp()
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
    await ctx.connectSeller()
    customer = await ctx.loginAs(UserRole.CLIENTE, { name: 'Ana Cliente' })
    partner = await ctx.loginAs(UserRole.ENTREGADOR, { name: 'Carlos Entregador' })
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
        unit: 'kg',
        isAvailable: true,
        isOrganic: false,
        isActive: true,
        searchText: 'banana prata',
    })
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const post = (path: string, token: string, body?: unknown) => ctx.request('POST', path, { token, body })

const orderOf = (res: ApiResponse, status = 200): OrderBody => expectSuccess<{ order: OrderBody }>(res, status).order

const place = async (body: Record<string, unknown> = {}): Promise<OrderBody> =>
    orderOf(
        await post('/api/orders', customer.accessToken, {
            items: [{ productId: banana.id, quantity: 2 }],
            addressId,
            paymentMethod: 'CASH',
            ...body,
        }),
        201
    )

const placeCard = () => place({ paymentMethod: 'CARD_ONLINE', card: CARD })

const getOrder = async (id: string): Promise<OrderBody> =>
    orderOf(await ctx.request('GET', `/api/orders/${id}`, { token: customer.accessToken }))

// os avisos do cliente (o de pedido novo vai para a loja)
const kinds = (): string[] =>
    ctx.mail.orderMails.filter((mail) => mail.kind !== 'new_order').map((mail) => mail.kind)

function only(kind: OrderUpdateMail['kind']): OrderUpdateMail {
    const mails = ctx.mail.ordersOf(kind)
    assert.equal(mails.length, 1, `esperava 1 e-mail "${kind}", vieram ${mails.length}`)
    return mails[0] as OrderUpdateMail
}

async function sendOut(id: string): Promise<OrderBody> {
    orderOf(await post(`/api/orders/${id}/confirm`, adminToken))
    orderOf(await post(`/api/orders/${id}/assign`, adminToken, { partnerId: partner.record.id }))
    orderOf(await post(`/api/orders/${id}/pack`, partner.accessToken))
    return orderOf(await post(`/api/orders/${id}/dispatch`, partner.accessToken))
}

// ---- testes ----

describe('e-mail de pedido recebido', () => {
    it('pedido na entrega: avisa o cliente na hora, com itens, troco e link', async () => {
        const order = await place({ changeFor: 50 })

        const mail = only('received')
        assert.deepEqual(mail.to, { name: 'Ana Cliente', email: customer.record.email })
        assert.equal(mail.order.number, `#${order.id.slice(-6).toUpperCase()}`)
        assert.equal(mail.order.url, `http://localhost:5173/orders/${order.id}`)
        assert.deepEqual(mail.order.items, [
            { name: 'Banana Prata', unit: 'kg', options: [], quantity: 2, totalCents: 1380 },
        ])
        assert.equal(mail.order.platformFeeCents, 99)
        assert.equal(mail.order.totalCents, 1380 + 499 + 99)
        assert.equal(mail.order.changeForCents, 5000)
        assert.equal(mail.order.address, 'Rua das Flores, 120 - Mucuri/BA')
        // o código só vai no "saiu para entrega"
        assert.equal(mail.order.deliveryCode, null)
    })

    it('Pix: nada enquanto não paga; um único aviso quando o pagamento é visto', async () => {
        const order = await place({ paymentMethod: 'PIX' })
        assert.deepEqual(kinds(), [])

        ctx.gateway.pay(ctx.gateway.lastPaymentId())
        // a página consulta o Mercado Pago no máximo a cada 5 s
        ctx.clock.advance(6_000)
        assert.equal((await getOrder(order.id)).status, 'PENDING')
        // consultas seguintes não repetem o aviso
        ctx.clock.advance(6_000)
        await getOrder(order.id)

        assert.deepEqual(kinds(), ['received'])
        assert.equal(only('received').order.paymentMethod, 'PIX')
    })

    it('cartão aprovado avisa na hora; cartão recusado não manda nada', async () => {
        await placeCard()
        assert.deepEqual(kinds(), ['received'])

        ctx.gateway.willCreate({ status: 'rejected', statusDetail: 'cc_rejected_other_reason' })
        const res = await post('/api/orders', customer.accessToken, {
            items: [{ productId: banana.id, quantity: 1 }],
            addressId,
            paymentMethod: 'CARD_ONLINE',
            card: CARD,
        })
        assert.equal(res.status, 402)
        assert.deepEqual(kinds(), ['received'])
    })

    it('Pix vencido ou cancelado antes de pagar não gera e-mail', async () => {
        const cancelled = await place({ paymentMethod: 'PIX' })
        orderOf(await post(`/api/orders/${cancelled.id}/cancel`, customer.accessToken, {}))

        const expired = await place({ paymentMethod: 'PIX' })
        ctx.clock.advance(32 * MINUTE_MS)
        customer = { ...customer, ...(await ctx.login(customer.record.email)) }
        assert.equal((await getOrder(expired.id)).status, 'CANCELLED')

        assert.deepEqual(kinds(), [])
    })
})

describe('e-mail de saiu para entrega', () => {
    it('vai só quando o entregador sai, com o código e o nome dele', async () => {
        const order = await place()
        await sendOut(order.id)
        assert.deepEqual(kinds(), ['received', 'out_for_delivery'])

        // o código que o cliente vê na página é o mesmo do e-mail
        const code = (await getOrder(order.id)).deliveryCode
        assert.ok(code)
        const mail = only('out_for_delivery')
        assert.equal(mail.order.deliveryCode, code)
        assert.equal(mail.order.partnerName, 'Carlos Entregador')

        // concluir a entrega não manda mais nada
        orderOf(await post(`/api/orders/${order.id}/deliver`, partner.accessToken, { code }))
        assert.deepEqual(kinds(), ['received', 'out_for_delivery'])
    })
})

describe('e-mail de cancelamento', () => {
    it('cancelado pelo cliente: sem motivo e sem estorno no pagamento na entrega', async () => {
        const order = await place()
        orderOf(await post(`/api/orders/${order.id}/cancel`, customer.accessToken, { reason: 'Pedi errado' }))

        const mail = only('cancelled')
        assert.equal(mail.order.cancelledBy, 'customer')
        assert.equal(mail.order.cancelReason, null)
        assert.equal(mail.order.refund, null)
    })

    it('cancelado pela loja depois de pago: motivo e estorno feito', async () => {
        const order = await placeCard()
        orderOf(await post(`/api/orders/${order.id}/cancel`, adminToken, { reason: 'Acabou a banana' }))

        const mail = only('cancelled')
        assert.equal(mail.order.cancelledBy, 'store')
        assert.equal(mail.order.cancelReason, 'Acabou a banana')
        assert.equal(mail.order.refund, 'done')
    })

    it('estorno que falhou: o e-mail diz que o dinheiro ainda vai voltar', async () => {
        const order = await placeCard()
        ctx.gateway.willFail('refund', new GatewayError('fora do ar', 500, 'http_500'))
        const cancelled = orderOf(await post(`/api/orders/${order.id}/cancel`, adminToken, { reason: 'Loja fechada' }))
        assert.equal(cancelled.payment?.status, 'REFUND_FAILED')

        assert.equal(only('cancelled').order.refund, 'pending')
    })
})

describe('falha no envio', () => {
    it('o provedor fora do ar não impede o pedido nem a próxima etapa', async () => {
        ctx.mail.failNext = new Error('Brevo fora do ar')
        const order = await place()
        assert.equal(order.status, 'PENDING')
        assert.deepEqual(kinds(), [])

        // o envio seguinte funciona normalmente
        await sendOut(order.id)
        assert.deepEqual(kinds(), ['out_for_delivery'])
    })
})

describe('e-mail de pedido novo para a loja', () => {
    it('loja sem lojista (a da plataforma): avisa o ADMIN, com o link do painel da plataforma', async () => {
        const order = await place()

        const mail = only('new_order')
        assert.equal(mail.to.name.length > 0, true)
        assert.notEqual(mail.to.email, customer.record.email)
        assert.equal(mail.order.url, 'http://localhost:5173/admin/orders')
        assert.equal(mail.order.number, `#${order.id.slice(-6).toUpperCase()}`)
        assert.equal(mail.order.customerName, 'Ana Cliente')
        assert.equal(mail.order.store.name, 'MucuriFood')
        assert.equal(mail.order.totalCents, 1380 + 499 + 99)
    })

    it('loja com lojista: só os lojistas ativos dela recebem, com o link do painel do lojista', async () => {
        const store = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé', phone: '(73) 99999-0000' })
        const owner = await ctx.loginAs(UserRole.LOJISTA, { name: 'Zé Lojista', storeId: store.id })
        // lojista desativado não recebe
        await ctx.seedUser({ role: UserRole.LOJISTA, name: 'Ex Lojista', storeId: store.id, isActive: false })
        // lojista de outra loja não recebe
        await ctx.loginAs(UserRole.LOJISTA, { name: 'Outra Loja', storeId: PRIMARY_STORE_ID })
        const xBurguer = await ctx.repos.products.create({
            storeId: store.id,
            name: 'X-Burguer',
            description: '',
            priceCents: 2500,
            originalPriceCents: null,
            image: 'https://cdn.exemplo.com/x.jpg',
            unit: 'un',
            isAvailable: true,
            isOrganic: false,
            isActive: true,
            searchText: 'x burguer',
        })

        orderOf(
            await post('/api/orders', customer.accessToken, {
                items: [{ productId: xBurguer.id, quantity: 2 }],
                addressId,
                paymentMethod: 'CASH',
            }),
            201
        )

        const mail = only('new_order')
        assert.deepEqual(mail.to, { name: 'Zé Lojista', email: owner.record.email })
        assert.equal(mail.order.url, 'http://localhost:5173/painel/orders')
        assert.deepEqual(mail.order.store, { name: 'Burguer do Zé', phone: '(73) 99999-0000' })
        // o cliente também é avisado, com a loja
        assert.deepEqual(only('received').order.store, { name: 'Burguer do Zé', phone: '(73) 99999-0000' })
    })

    it('Pix: a loja só é avisada quando o pagamento é visto, uma vez', async () => {
        const order = await place({ paymentMethod: 'PIX' })
        assert.equal(ctx.mail.ordersOf('new_order').length, 0)

        ctx.gateway.pay(ctx.gateway.lastPaymentId())
        ctx.clock.advance(6_000)
        await getOrder(order.id)
        ctx.clock.advance(6_000)
        await getOrder(order.id)
        assert.equal(ctx.mail.ordersOf('new_order').length, 1)
    })

    it('cartão recusado não avisa a loja', async () => {
        ctx.gateway.willCreate({ status: 'rejected', statusDetail: 'cc_rejected_other_reason' })
        await post('/api/orders', customer.accessToken, {
            items: [{ productId: banana.id, quantity: 2 }],
            addressId,
            paymentMethod: 'CARD_ONLINE',
            card: CARD,
        })
        assert.equal(ctx.mail.ordersOf('new_order').length, 0)
    })
})

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product } from '../src/generated/prisma/client.js'
import type { CreateProductData } from '../src/repositories/ProductRepository.js'
import {
    MINUTE_MS,
    expectError,
    expectSuccess,
    startTestApp,
    type ApiResponse,
    type Session,
    type TestContext,
} from './support/testApp.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'

interface OrderBody {
    id: string
    status: string
    paymentMethod: string
    changeFor: number | null
    subtotal: number
    deliveryFee: number
    total: number
    paidAt: string | null
    items: { productId: string | null; name: string; price: number; quantity: number; total: number }[]
    shippingAddress: { label: string; address: string; city: string; state: string; zip: string }
    customer: { id: string; name: string; phone: string; email: string | null }
    deliveryPartner: { id: string; name: string; phone: string; vehicleType: string } | null
    deliveryCode: string | null
    partnerLocation: { lat: number; lng: number; updatedAt: string } | null
    statusHistory: { status: string; actorRole: string; note: string }[]
}

interface QuoteBody {
    quote: {
        items: { productId: string; price: number; quantity: number; total: number; stock: number }[]
        subtotal: number
        deliveryFee: number
        total: number
        freeDeliveryAbove: number
    }
}

interface OrderPageBody {
    items: OrderBody[]
    total: number
    page: number
    limit: number
}

type Login = Session & { record: { id: string; name: string; email: string } }

let ctx: TestContext
let adminToken: string
let customer: Login
let partner: Login
let addressId: string
let banana: Product
let leite: Product

beforeEach(async () => {
    ctx = await startTestApp()
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
    customer = await ctx.loginAs(UserRole.CLIENTE)
    partner = await ctx.loginAs(UserRole.ENTREGADOR, { name: 'Carlos Entregador' })
    await ctx.repos.users.setAvailability(partner.record.id, true)
    addressId = await createAddress(customer.accessToken)
    banana = await seedProduct('Banana Prata', 690, 10)
    leite = await seedProduct('Leite Integral', 549, 3)
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const seedProduct = (name: string, priceCents: number, stock: number, overrides: Partial<CreateProductData> = {}) =>
    ctx.repos.products.create({
        storeId: PRIMARY_STORE_ID,
        name,
        description: '',
        priceCents,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/produto.jpg',
        category: 'frutas-vegetais',
        unit: 'un',
        stock,
        isOrganic: false,
        isActive: true,
        searchText: name.toLowerCase(),
        ...overrides,
    })

const stockOf = async (product: Product): Promise<number> => (await ctx.repos.products.findById(product.id))?.stock ?? -1

async function createAddress(token: string, body: Record<string, unknown> = {}): Promise<string> {
    const res = await ctx.request('POST', '/api/addresses', {
        token,
        body: {
            label: 'Casa',
            address: 'Rua das Flores, 120, Centro',
            city: 'Teófilo Otoni',
            state: 'MG',
            zip: '39800-000',
            lat: -17.8575,
            lng: -41.5053,
            ...body,
        },
    })
    return expectSuccess<{ address: { id: string } }>(res, 201).address.id
}

const orderRequest = (body: Record<string, unknown> = {}, token = customer.accessToken): Promise<ApiResponse> =>
    ctx.request('POST', '/api/orders', {
        token,
        body: { items: [{ productId: banana.id, quantity: 2 }], addressId, paymentMethod: 'CASH', ...body },
    })

const placeOrder = async (body: Record<string, unknown> = {}, token = customer.accessToken): Promise<OrderBody> =>
    expectSuccess<{ order: OrderBody }>(await orderRequest(body, token), 201).order

const post = (path: string, token: string, body?: unknown) => ctx.request('POST', path, { token, body })

const orderOf = (res: ApiResponse, status = 200): OrderBody => expectSuccess<{ order: OrderBody }>(res, status).order

const getOrder = async (id: string, token: string): Promise<OrderBody> =>
    orderOf(await ctx.request('GET', `/api/orders/${id}`, { token }))

const confirmAndAssign = async (id: string, partnerId = partner.record.id): Promise<OrderBody> => {
    orderOf(await post(`/api/orders/${id}/confirm`, adminToken))
    return orderOf(await post(`/api/orders/${id}/assign`, adminToken, { partnerId }))
}

const sendOut = async (id: string): Promise<OrderBody> => {
    await confirmAndAssign(id)
    orderOf(await post(`/api/orders/${id}/pack`, partner.accessToken))
    return orderOf(await post(`/api/orders/${id}/dispatch`, partner.accessToken))
}

const wrongCode = (code: string | null): string => (code === '000000' ? '111111' : '000000')

// ---- testes ----

describe('POST /api/orders/quote', () => {
    it('usa os preços do catálogo e cobra a entrega até R$ 60', async () => {
        const res = await post('/api/orders/quote', customer.accessToken, {
            items: [
                { productId: banana.id, quantity: 2 },
                { productId: leite.id, quantity: 1 },
            ],
        })
        const { quote } = expectSuccess<QuoteBody>(res, 200)
        assert.deepEqual(
            quote.items.map((item) => [item.productId, item.price, item.quantity, item.total]),
            [
                [banana.id, 6.9, 2, 13.8],
                [leite.id, 5.49, 1, 5.49],
            ]
        )
        assert.equal(quote.subtotal, 19.29)
        assert.equal(quote.deliveryFee, 4.99)
        assert.equal(quote.total, 24.28)
        assert.equal(quote.freeDeliveryAbove, 60)
    })

    it('a entrega só é grátis acima de R$ 60', async () => {
        const cesta = await seedProduct('Cesta de frutas', 3000, 5)
        const exactly60 = expectSuccess<QuoteBody>(
            await post('/api/orders/quote', customer.accessToken, { items: [{ productId: cesta.id, quantity: 2 }] }),
            200
        ).quote
        assert.equal(exactly60.subtotal, 60)
        assert.equal(exactly60.deliveryFee, 4.99)

        const above60 = expectSuccess<QuoteBody>(
            await post('/api/orders/quote', customer.accessToken, {
                items: [
                    { productId: cesta.id, quantity: 2 },
                    { productId: banana.id, quantity: 1 },
                ],
            }),
            200
        ).quote
        assert.equal(above60.deliveryFee, 0)
        assert.equal(above60.total, 66.9)
    })

    it('diz o que mudou em cada item indisponível', async () => {
        const oculto = await seedProduct('Produto oculto', 1000, 5, { isActive: false })
        const esgotado = await seedProduct('Produto esgotado', 1000, 0)
        const missingId = randomUUID()

        const res = await post('/api/orders/quote', customer.accessToken, {
            items: [
                { productId: banana.id, quantity: 1 },
                { productId: leite.id, quantity: 5 },
                { productId: oculto.id, quantity: 1 },
                { productId: esgotado.id, quantity: 1 },
                { productId: missingId, quantity: 1 },
            ],
        })
        const error = expectError(res, 409, ErrorCode.ITEMS_UNAVAILABLE)
        assert.deepEqual(error.details, {
            [leite.id]: 'Só restam 3 unidades.',
            [oculto.id]: 'Produto indisponível.',
            [esgotado.id]: 'Produto esgotado.',
            [missingId]: 'Produto indisponível.',
        })
    })

    it('valida o carrinho: lista, quantidade, produto repetido e campos de preço', async () => {
        const empty = await post('/api/orders/quote', customer.accessToken, { items: [] })
        assert.equal(expectError(empty, 400, ErrorCode.VALIDATION_ERROR).details?.items, 'Deve ter de 1 a 30 itens.')

        const res = await post('/api/orders/quote', customer.accessToken, {
            items: [{ productId: banana.id, quantity: 0, price: 0.01 }, { productId: 'abc', quantity: 1 }, 'banana'],
        })
        const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)
        assert.match(error.details?.['items.0.quantity'] ?? '', /entre 1 e 99/)
        assert.equal(error.details?.['items.0.price'], 'Campo não permitido.')
        assert.equal(error.details?.['items.1.productId'], 'Identificador inválido.')
        assert.equal(error.details?.['items.2'], 'Deve ser um objeto.')

        const repeated = await post('/api/orders/quote', customer.accessToken, {
            items: [
                { productId: banana.id, quantity: 1 },
                { productId: banana.id, quantity: 2 },
            ],
        })
        assert.match(expectError(repeated, 400, ErrorCode.VALIDATION_ERROR).details?.items ?? '', /mais de uma vez/)

        const tooMany = Array.from({ length: 31 }, () => ({ productId: randomUUID(), quantity: 1 }))
        expectError(await post('/api/orders/quote', customer.accessToken, { items: tooMany }), 400, ErrorCode.VALIDATION_ERROR)
    })
})

describe('POST /api/orders', () => {
    it('grava o pedido com preço e endereço copiados e baixa o estoque', async () => {
        const order = await placeOrder({
            items: [
                { productId: banana.id, quantity: 2 },
                { productId: leite.id, quantity: 1 },
            ],
        })

        assert.equal(order.status, 'PENDING')
        assert.equal(order.paymentMethod, 'CASH')
        assert.equal(order.subtotal, 19.29)
        assert.equal(order.deliveryFee, 4.99)
        assert.equal(order.total, 24.28)
        assert.equal(order.paidAt, null)
        assert.deepEqual(
            order.items.map((item) => [item.name, item.price, item.quantity, item.total]),
            [
                ['Banana Prata', 6.9, 2, 13.8],
                ['Leite Integral', 5.49, 1, 5.49],
            ]
        )
        assert.deepEqual(order.shippingAddress, {
            label: 'Casa',
            address: 'Rua das Flores, 120, Centro',
            city: 'Teófilo Otoni',
            state: 'MG',
            zip: '39800000',
            lat: -17.8575,
            lng: -41.5053,
        })
        assert.match(order.deliveryCode ?? '', /^\d{6}$/)
        assert.equal(order.customer.email, customer.record.email)
        assert.equal(order.deliveryPartner, null)
        assert.deepEqual(order.statusHistory.map((event) => [event.status, event.actorRole]), [['PENDING', 'CLIENTE']])
        assert.equal(await stockOf(banana), 8)
        assert.equal(await stockOf(leite), 2)

        // mudar o produto ou o endereço depois não altera o pedido
        ctx.repos.products.set(banana.id, { priceCents: 990, name: 'Banana Nanica' })
        await ctx.request('PATCH', `/api/addresses/${addressId}`, {
            token: customer.accessToken,
            body: { address: 'Avenida Nova, 1' },
        })
        const again = await getOrder(order.id, customer.accessToken)
        assert.equal(again.items[0]?.name, 'Banana Prata')
        assert.equal(again.items[0]?.price, 6.9)
        assert.equal(again.shippingAddress.address, 'Rua das Flores, 120, Centro')
    })

    it('recusa o pedido se o total visto na revisão mudou', async () => {
        expectError(await orderRequest({ expectedTotal: 18 }), 409, ErrorCode.PRICE_CHANGED)
        assert.equal(await stockOf(banana), 10)

        const order = await placeOrder({ expectedTotal: 18.79 })
        assert.equal(order.total, 18.79)
    })

    it('troco só em dinheiro e para um valor acima do total', async () => {
        const card = await orderRequest({ paymentMethod: 'CARD_ON_DELIVERY', changeFor: 50 })
        assert.match(expectError(card, 400, ErrorCode.VALIDATION_ERROR).details?.changeFor ?? '', /dinheiro/)

        const low = await orderRequest({ changeFor: 10 })
        assert.match(expectError(low, 400, ErrorCode.VALIDATION_ERROR).details?.changeFor ?? '', /R\$ 18,79/)

        assert.equal((await placeOrder({ changeFor: 50 })).changeFor, 50)
        assert.equal((await placeOrder({ paymentMethod: 'CARD_ON_DELIVERY' })).changeFor, null)
    })

    it('recusa forma de pagamento desconhecida', async () => {
        const res = await orderRequest({ paymentMethod: 'BOLETO' })
        assert.match(
            expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.paymentMethod ?? '',
            /CASH, CARD_ON_DELIVERY, PIX, CARD_ONLINE/
        )
    })

    it('o endereço precisa ser do próprio cliente', async () => {
        const other = await ctx.loginAs(UserRole.CLIENTE)
        const otherAddress = await createAddress(other.accessToken)
        const res = await orderRequest({ addressId: otherAddress })
        assert.equal(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.addressId, 'Endereço não encontrado.')
    })

    it('sem estoque para um item, nada é gravado', async () => {
        const res = await orderRequest({
            items: [
                { productId: banana.id, quantity: 2 },
                { productId: leite.id, quantity: 5 },
            ],
        })
        expectError(res, 409, ErrorCode.ITEMS_UNAVAILABLE)
        assert.equal(await stockOf(banana), 10)
        const mine = expectSuccess<OrderPageBody>(
            await ctx.request('GET', '/api/orders/mine', { token: customer.accessToken }),
            200
        )
        assert.equal(mine.total, 0)
    })

    it('produto que muda entre a cotação e a gravação não deixa o pedido passar', async () => {
        // a loja muda o preço no meio do caminho
        ctx.repos.orders.beforeNextCreate(async () => ctx.repos.products.set(banana.id, { priceCents: 790 }))
        expectError(await orderRequest(), 409, ErrorCode.PRICE_CHANGED)
        assert.equal(await stockOf(banana), 10)

        // outro pedido leva quase todo o estoque no meio do caminho
        ctx.repos.orders.beforeNextCreate(async () => ctx.repos.products.set(banana.id, { stock: 1 }))
        const res = await orderRequest()
        assert.deepEqual(expectError(res, 409, ErrorCode.ITEMS_UNAVAILABLE).details, {
            [banana.id]: 'Só resta 1 unidade.',
        })
        assert.equal(await stockOf(banana), 1)
    })

    it('só clientes fazem pedidos', async () => {
        expectError(await ctx.request('POST', '/api/orders', { body: {} }), 401, ErrorCode.UNAUTHENTICATED)
        expectError(await orderRequest({}, adminToken), 403, ErrorCode.FORBIDDEN)
        expectError(await orderRequest({}, partner.accessToken), 403, ErrorCode.FORBIDDEN)
    })
})

describe('etapas do pedido', () => {
    it('fluxo completo: confirmar, atribuir, embalar, sair e entregar com o código', async () => {
        const { id, deliveryCode } = await placeOrder()

        const confirmed = orderOf(await post(`/api/orders/${id}/confirm`, adminToken))
        assert.equal(confirmed.status, 'CONFIRMED')

        const assigned = orderOf(await post(`/api/orders/${id}/assign`, adminToken, { partnerId: partner.record.id }))
        assert.equal(assigned.status, 'ASSIGNED')
        assert.deepEqual(assigned.deliveryPartner, {
            id: partner.record.id,
            name: 'Carlos Entregador',
            phone: '(33) 99999-0000',
            vehicleType: 'bike',
        })
        assert.equal(assigned.statusHistory.slice(-1)[0]?.note, 'Entregador: Carlos Entregador')

        // o código é só do cliente; o e-mail do cliente não vai para o entregador
        const asPartner = await getOrder(id, partner.accessToken)
        assert.equal(asPartner.deliveryCode, null)
        assert.equal(asPartner.customer.email, null)
        assert.equal(asPartner.customer.phone, '(33) 99999-0000')
        const asAdmin = await getOrder(id, adminToken)
        assert.equal(asAdmin.deliveryCode, null)
        assert.equal(asAdmin.customer.email, customer.record.email)
        assert.equal((await getOrder(id, customer.accessToken)).deliveryCode, deliveryCode)

        assert.equal(orderOf(await post(`/api/orders/${id}/pack`, partner.accessToken)).status, 'PACKED')
        assert.equal(orderOf(await post(`/api/orders/${id}/dispatch`, partner.accessToken)).status, 'OUT_FOR_DELIVERY')

        expectError(
            await post(`/api/orders/${id}/deliver`, partner.accessToken, { code: wrongCode(deliveryCode) }),
            400,
            ErrorCode.DELIVERY_CODE_INVALID
        )
        const delivered = orderOf(await post(`/api/orders/${id}/deliver`, partner.accessToken, { code: deliveryCode }))
        assert.equal(delivered.status, 'DELIVERED')
        assert.ok(delivered.paidAt, 'pagamento na entrega: entregue já fica pago')

        const final = await getOrder(id, customer.accessToken)
        assert.equal(final.deliveryCode, null)
        assert.deepEqual(
            final.statusHistory.map((event) => [event.status, event.actorRole]),
            [
                ['PENDING', 'CLIENTE'],
                ['CONFIRMED', 'ADMIN'],
                ['ASSIGNED', 'ADMIN'],
                ['PACKED', 'ENTREGADOR'],
                ['OUT_FOR_DELIVERY', 'ENTREGADOR'],
                ['DELIVERED', 'ENTREGADOR'],
            ]
        )
    })

    it('etapa fora de ordem dá 409 com a explicação', async () => {
        const { id } = await placeOrder()
        const assignEarly = await post(`/api/orders/${id}/assign`, adminToken, { partnerId: partner.record.id })
        assert.match(expectError(assignEarly, 409, ErrorCode.ORDER_STATUS_CONFLICT).message, /confirmados/)

        await confirmAndAssign(id)
        expectError(await post(`/api/orders/${id}/confirm`, adminToken), 409, ErrorCode.ORDER_STATUS_CONFLICT)
        const dispatchEarly = await post(`/api/orders/${id}/dispatch`, partner.accessToken)
        assert.match(expectError(dispatchEarly, 409, ErrorCode.ORDER_STATUS_CONFLICT).message, /Embale/)
        const deliverEarly = await post(`/api/orders/${id}/deliver`, partner.accessToken, { code: '123456' })
        expectError(deliverEarly, 409, ErrorCode.ORDER_STATUS_CONFLICT)
    })

    it('só o entregador do pedido o enxerga e mexe nele', async () => {
        const { id } = await placeOrder()
        const other = await ctx.loginAs(UserRole.ENTREGADOR)
        await ctx.repos.users.setAvailability(other.record.id, true)
        const otherCustomer = await ctx.loginAs(UserRole.CLIENTE)

        // antes de ter entregador, nenhum entregador enxerga o pedido
        expectError(await ctx.request('GET', `/api/orders/${id}`, { token: partner.accessToken }), 404, ErrorCode.NOT_FOUND)
        await confirmAndAssign(id)

        expectError(await ctx.request('GET', `/api/orders/${id}`, { token: other.accessToken }), 404, ErrorCode.NOT_FOUND)
        expectError(await post(`/api/orders/${id}/pack`, other.accessToken), 404, ErrorCode.NOT_FOUND)
        expectError(await ctx.request('GET', `/api/orders/${id}`, { token: otherCustomer.accessToken }), 404, ErrorCode.NOT_FOUND)
        expectError(await post(`/api/orders/${id}/confirm`, customer.accessToken), 403, ErrorCode.FORBIDDEN)
        expectError(await post(`/api/orders/${id}/pack`, adminToken), 403, ErrorCode.FORBIDDEN)
        expectError(await ctx.request('GET', '/api/orders/abc', { token: adminToken }), 404, ErrorCode.NOT_FOUND)
    })

    it('a atribuição exige um entregador ativo e disponível', async () => {
        const { id } = await placeOrder()
        orderOf(await post(`/api/orders/${id}/confirm`, adminToken))

        const busy = await ctx.loginAs(UserRole.ENTREGADOR)
        const unavailable = await post(`/api/orders/${id}/assign`, adminToken, { partnerId: busy.record.id })
        assert.match(expectError(unavailable, 400, ErrorCode.VALIDATION_ERROR).details?.partnerId ?? '', /indisponível/)

        for (const partnerId of [customer.record.id, randomUUID()]) {
            const res = await post(`/api/orders/${id}/assign`, adminToken, { partnerId })
            assert.equal(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.partnerId, 'Entregador não encontrado.')
        }

        orderOf(await post(`/api/orders/${id}/assign`, adminToken, { partnerId: partner.record.id }))
        const again = await post(`/api/orders/${id}/assign`, adminToken, { partnerId: partner.record.id })
        expectError(again, 400, ErrorCode.INVALID_OPERATION)

        // antes de embalar, a loja pode trocar o entregador
        await ctx.repos.users.setAvailability(busy.record.id, true)
        const swapped = orderOf(await post(`/api/orders/${id}/assign`, adminToken, { partnerId: busy.record.id }))
        assert.equal(swapped.deliveryPartner?.id, busy.record.id)
        expectError(await ctx.request('GET', `/api/orders/${id}`, { token: partner.accessToken }), 404, ErrorCode.NOT_FOUND)
    })

    it('o código bloqueia por 15 minutos depois de 5 erros seguidos', async () => {
        const { id, deliveryCode } = await placeOrder()
        await sendOut(id)
        const wrong = { code: wrongCode(deliveryCode) }

        for (let attempt = 1; attempt <= 4; attempt += 1) {
            expectError(await post(`/api/orders/${id}/deliver`, partner.accessToken, wrong), 400, ErrorCode.DELIVERY_CODE_INVALID)
        }
        expectError(await post(`/api/orders/${id}/deliver`, partner.accessToken, wrong), 429, ErrorCode.DELIVERY_CODE_LOCKED)
        // nem o código certo passa durante o bloqueio
        expectError(
            await post(`/api/orders/${id}/deliver`, partner.accessToken, { code: deliveryCode }),
            429,
            ErrorCode.DELIVERY_CODE_LOCKED
        )

        ctx.clock.advance(14 * MINUTE_MS)
        expectError(
            await post(`/api/orders/${id}/deliver`, partner.accessToken, { code: deliveryCode }),
            429,
            ErrorCode.DELIVERY_CODE_LOCKED
        )

        // passado o bloqueio (e vencido o token de 15 minutos, o entregador entra de novo)
        ctx.clock.advance(MINUTE_MS)
        const token = (await ctx.login(partner.record.email)).accessToken
        const delivered = orderOf(await post(`/api/orders/${id}/deliver`, token, { code: deliveryCode }))
        assert.equal(delivered.status, 'DELIVERED')
    })

    it('o entregador que desiste devolve o pedido para a loja', async () => {
        const { id } = await placeOrder()
        await confirmAndAssign(id)
        orderOf(await post(`/api/orders/${id}/pack`, partner.accessToken))

        const noReason = await post(`/api/orders/${id}/release`, partner.accessToken, {})
        assert.equal(expectError(noReason, 400, ErrorCode.VALIDATION_ERROR).details?.reason, 'Campo obrigatório.')

        const released = orderOf(
            await post(`/api/orders/${id}/release`, partner.accessToken, { reason: 'Pneu furado no caminho' })
        )
        assert.equal(released.status, 'CONFIRMED')
        assert.equal(released.deliveryPartner, null)
        const event = released.statusHistory.slice(-1)[0]
        assert.deepEqual(
            [event?.status, event?.actorRole, event?.note],
            ['CONFIRMED', 'ENTREGADOR', 'Pneu furado no caminho']
        )
        expectError(await ctx.request('GET', `/api/orders/${id}`, { token: partner.accessToken }), 404, ErrorCode.NOT_FOUND)

        // a loja escolhe um entregador de novo
        assert.equal(
            orderOf(await post(`/api/orders/${id}/assign`, adminToken, { partnerId: partner.record.id })).status,
            'ASSIGNED'
        )
    })
})

describe('cancelamento', () => {
    it('o cliente cancela antes do entregador, e o estoque volta', async () => {
        const { id } = await placeOrder()
        assert.equal(await stockOf(banana), 8)

        const cancelled = orderOf(await post(`/api/orders/${id}/cancel`, customer.accessToken))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.deepEqual(
            [cancelled.statusHistory.slice(-1)[0]?.status, cancelled.statusHistory.slice(-1)[0]?.actorRole],
            ['CANCELLED', 'CLIENTE']
        )
        assert.equal(await stockOf(banana), 10)

        const again = await post(`/api/orders/${id}/cancel`, customer.accessToken)
        assert.equal(expectError(again, 409, ErrorCode.ORDER_STATUS_CONFLICT).message, 'Este pedido já foi cancelado.')
        assert.equal(await stockOf(banana), 10)
    })

    it('com o entregador, só a loja cancela, e precisa do motivo', async () => {
        const { id } = await placeOrder()
        await sendOut(id)

        const byCustomer = await post(`/api/orders/${id}/cancel`, customer.accessToken, { reason: 'Desisti' })
        assert.match(expectError(byCustomer, 409, ErrorCode.ORDER_STATUS_CONFLICT).message, /Fale com a loja/)

        const noReason = await post(`/api/orders/${id}/cancel`, adminToken)
        assert.match(expectError(noReason, 400, ErrorCode.VALIDATION_ERROR).details?.reason ?? '', /motivo/)

        const cancelled = orderOf(await post(`/api/orders/${id}/cancel`, adminToken, { reason: 'Cliente ausente' }))
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal(cancelled.statusHistory.slice(-1)[0]?.note, 'Cliente ausente')
        assert.equal(await stockOf(banana), 10)
        // o entregador continua vendo o pedido, agora cancelado
        assert.equal((await getOrder(id, partner.accessToken)).status, 'CANCELLED')
    })

    it('pedido entregue não pode ser cancelado', async () => {
        const { id, deliveryCode } = await placeOrder()
        await sendOut(id)
        orderOf(await post(`/api/orders/${id}/deliver`, partner.accessToken, { code: deliveryCode }))

        const res = await post(`/api/orders/${id}/cancel`, adminToken, { reason: 'Engano' })
        assert.equal(expectError(res, 409, ErrorCode.ORDER_STATUS_CONFLICT).message, 'Este pedido já foi entregue.')
        assert.equal(await stockOf(banana), 8)
    })

    it('entregador não cancela pedido', async () => {
        const { id } = await placeOrder()
        await confirmAndAssign(id)
        expectError(await post(`/api/orders/${id}/cancel`, partner.accessToken), 403, ErrorCode.FORBIDDEN)
    })
})

describe('posição do entregador', () => {
    const TEOFILO_OTONI = { lat: -17.8575, lng: -41.5053 }

    const putLocation = (token: string, body: unknown): Promise<ApiResponse> =>
        ctx.request('PUT', '/api/orders/deliveries/location', { token, body })

    const updatedBy = async (token: string, body: unknown = TEOFILO_OTONI): Promise<number> =>
        expectSuccess<{ updated: number }>(await putLocation(token, body), 200).updated

    it('com o pedido em rota, a posição chega ao cliente, à loja e ao entregador', async () => {
        const { id } = await placeOrder()
        await sendOut(id)

        assert.equal(await updatedBy(partner.accessToken), 1)

        for (const token of [customer.accessToken, adminToken, partner.accessToken]) {
            const { partnerLocation } = await getOrder(id, token)
            assert.equal(partnerLocation?.lat, TEOFILO_OTONI.lat)
            assert.equal(partnerLocation?.lng, TEOFILO_OTONI.lng)
            assert.ok(partnerLocation && !Number.isNaN(Date.parse(partnerLocation.updatedAt)))
        }
    })

    it('antes de sair para entrega, a posição não é gravada', async () => {
        const { id } = await placeOrder()
        await confirmAndAssign(id)
        assert.equal(await updatedBy(partner.accessToken), 0)

        orderOf(await post(`/api/orders/${id}/pack`, partner.accessToken))
        assert.equal(await updatedBy(partner.accessToken), 0)
        assert.equal((await getOrder(id, customer.accessToken)).partnerLocation, null)
    })

    it('a posição some quando o pedido é entregue ou volta para a loja', async () => {
        const delivered = await placeOrder()
        const released = await placeOrder()
        await sendOut(delivered.id)
        await sendOut(released.id)
        assert.equal(await updatedBy(partner.accessToken), 2, 'um envio vale para todos os pedidos em rota')

        const { deliveryCode } = await getOrder(delivered.id, customer.accessToken)
        orderOf(await post(`/api/orders/${delivered.id}/deliver`, partner.accessToken, { code: deliveryCode }))
        orderOf(await post(`/api/orders/${released.id}/release`, partner.accessToken, { reason: 'Pneu furado' }))

        for (const id of [delivered.id, released.id]) {
            assert.equal((await getOrder(id, adminToken)).partnerLocation, null)
            const stored = await ctx.repos.orders.findById(id)
            assert.deepEqual([stored?.partnerLat, stored?.partnerLng, stored?.partnerLocatedAt], [null, null, null])
        }
        assert.equal(await updatedBy(partner.accessToken), 0, 'sem pedido em rota, nada é gravado')
    })

    it('outro entregador não mexe na posição dos pedidos que não são dele', async () => {
        const { id } = await placeOrder()
        await sendOut(id)
        await updatedBy(partner.accessToken)
        const other = await ctx.loginAs(UserRole.ENTREGADOR)

        assert.equal(await updatedBy(other.accessToken, { lat: 0, lng: 0 }), 0)
        assert.equal((await getOrder(id, customer.accessToken)).partnerLocation?.lat, TEOFILO_OTONI.lat)
    })

    it('valida as coordenadas e só aceita entregador', async () => {
        const invalid = [
            { lat: 91, lng: 0 },
            { lat: 0, lng: -181 },
            { lat: -17.8 },
            { lat: '-17.8', lng: '-41.5' },
            { lat: 0, lng: 0, accuracy: 5 },
        ]
        for (const body of invalid) {
            expectError(await putLocation(partner.accessToken, body), 400, ErrorCode.VALIDATION_ERROR)
        }
        expectError(await putLocation(customer.accessToken, TEOFILO_OTONI), 403, ErrorCode.FORBIDDEN)
        expectError(await putLocation(adminToken, TEOFILO_OTONI), 403, ErrorCode.FORBIDDEN)
    })

    it('limita os envios por minuto de cada entregador', async () => {
        await ctx.close()
        ctx = await startTestApp({ rateLimit: { locationPerMinute: 2 } })
        const limited = await ctx.loginAs(UserRole.ENTREGADOR)
        const other = await ctx.loginAs(UserRole.ENTREGADOR)

        await updatedBy(limited.accessToken)
        await updatedBy(limited.accessToken)
        expectError(await putLocation(limited.accessToken, TEOFILO_OTONI), 429, ErrorCode.RATE_LIMITED)
        assert.equal(await updatedBy(other.accessToken), 0, 'o limite é por entregador')
    })
})

describe('listas de pedidos', () => {
    it('o cliente vê só os próprios, dos mais recentes aos mais antigos', async () => {
        const first = await placeOrder()
        const second = await placeOrder({ items: [{ productId: leite.id, quantity: 1 }] })
        const other = await ctx.loginAs(UserRole.CLIENTE)
        await placeOrder({ addressId: await createAddress(other.accessToken) }, other.accessToken)

        const mine = expectSuccess<OrderPageBody>(
            await ctx.request('GET', '/api/orders/mine', { token: customer.accessToken }),
            200
        )
        assert.equal(mine.total, 2)
        assert.deepEqual(
            mine.items.map((order) => order.id),
            [second.id, first.id]
        )

        const page2 = expectSuccess<OrderPageBody>(
            await ctx.request('GET', '/api/orders/mine?limit=1&page=2', { token: customer.accessToken }),
            200
        )
        assert.deepEqual(
            page2.items.map((order) => order.id),
            [first.id]
        )
    })

    it('a loja vê todos e filtra por etapa', async () => {
        const pending = await placeOrder()
        const confirmed = await placeOrder()
        orderOf(await post(`/api/orders/${confirmed.id}/confirm`, adminToken))

        const all = expectSuccess<OrderPageBody>(await ctx.request('GET', '/api/orders', { token: adminToken }), 200)
        assert.equal(all.total, 2)
        const onlyPending = expectSuccess<OrderPageBody>(
            await ctx.request('GET', '/api/orders?status=PENDING', { token: adminToken }),
            200
        )
        assert.deepEqual(
            onlyPending.items.map((order) => order.id),
            [pending.id]
        )

        expectError(await ctx.request('GET', '/api/orders?status=Entregue', { token: adminToken }), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await ctx.request('GET', '/api/orders', { token: customer.accessToken }), 403, ErrorCode.FORBIDDEN)
    })

    it('o entregador vê as entregas em andamento e as concluídas', async () => {
        const active = await placeOrder()
        const done = await placeOrder()
        await placeOrder() // sem entregador: não aparece
        await confirmAndAssign(active.id)
        await sendOut(done.id)
        orderOf(await post(`/api/orders/${done.id}/deliver`, partner.accessToken, { code: done.deliveryCode }))

        const list = async (query: string) =>
            expectSuccess<OrderPageBody>(
                await ctx.request('GET', `/api/orders/deliveries${query}`, { token: partner.accessToken }),
                200
            ).items.map((order) => order.id)

        assert.deepEqual(await list('?active=true'), [active.id])
        assert.deepEqual(await list('?active=false'), [done.id])
        assert.deepEqual(await list(''), [done.id, active.id])
        expectError(
            await ctx.request('GET', '/api/orders/deliveries', { token: customer.accessToken }),
            403,
            ErrorCode.FORBIDDEN
        )
    })
})

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { StoreStatus } from '../src/enums/StoreStatus.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product, Store } from '../src/generated/prisma/client.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import { expectError, expectSuccess, startTestApp, type ApiResponse, type Session, type TestContext } from './support/testApp.js'

// Várias lojas na mesma plataforma: cada produto, pedido e entregador é de uma
// loja, e as regras de entrega são as da loja do pedido.

interface StoreRef {
    id: string
    slug: string
    name: string
}

interface ProductBody {
    id: string
    storeId: string
    name: string
}

interface QuoteBody {
    subtotal: number
    deliveryFee: number
    total: number
    freeDeliveryAbove: number | null
    store: StoreRef
}

interface OrderBody {
    id: string
    status: string
    store: StoreRef
    deliveryFee: number
    total: number
}

let ctx: TestContext
let adminToken: string
let customer: Session
let addressId: string
let banana: Product
let burguerDoZe: Store
let xBurguer: Product

// ponto da segunda loja, para conferir de onde sai a rota
const PONTO_DO_ZE = { lat: -18.0861, lng: -39.5512 }

beforeEach(async () => {
    ctx = await startTestApp()
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
    customer = await ctx.loginAs(UserRole.CLIENTE)
    addressId = await createAddress()

    // loja principal: as regras de sempre (R$ 4,99, grátis acima de R$ 60)
    banana = await seedProduct(PRIMARY_STORE_ID, 'Banana Prata', 690)

    // segunda loja: entrega de R$ 7,00, nunca grátis, pedido mínimo de R$ 30
    burguerDoZe = ctx.repos.store.add({
        slug: 'burguer-do-ze',
        name: 'Burguer do Zé',
        deliveryFeeCents: 700,
        freeDeliveryAboveCents: null,
        minOrderCents: 3000,
        address: 'Avenida Central, 469, Centro',
        city: 'Mucuri',
        state: 'BA',
        zip: '45930000',
        ...PONTO_DO_ZE,
    })
    xBurguer = await seedProduct(burguerDoZe.id, 'X-Burguer', 2500)
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const seedProduct = (storeId: string, name: string, priceCents: number) =>
    ctx.repos.products.create({
        storeId,
        name,
        description: '',
        priceCents,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/produto.jpg',
        category: 'frutas-vegetais',
        unit: 'un',
        stock: 50,
        isOrganic: false,
        isActive: true,
        searchText: name.toLowerCase(),
    })

async function createAddress(): Promise<string> {
    const res = await ctx.request('POST', '/api/addresses', {
        token: customer.accessToken,
        body: {
            label: 'Casa',
            address: 'Rua Severino Vieira, 45, Centro',
            city: 'Mucuri',
            state: 'BA',
            zip: '45930-000',
            lat: -18.0878,
            lng: -39.5514,
        },
    })
    return expectSuccess<{ address: { id: string } }>(res, 201).address.id
}

const post = (path: string, token: string, body?: unknown): Promise<ApiResponse> =>
    ctx.request('POST', path, { token, body })

const quoteRequest = (items: { productId: string; quantity: number }[]): Promise<ApiResponse> =>
    post('/api/orders/quote', customer.accessToken, { items })

const quoteOf = async (items: { productId: string; quantity: number }[]): Promise<QuoteBody> =>
    expectSuccess<{ quote: QuoteBody }>(await quoteRequest(items), 200).quote

const placeOrder = async (productId: string, quantity: number): Promise<OrderBody> => {
    const res = await post('/api/orders', customer.accessToken, {
        items: [{ productId, quantity }],
        addressId,
        paymentMethod: 'CASH',
    })
    return expectSuccess<{ order: OrderBody }>(res, 201).order
}

const listProducts = async (query = '', token?: string): Promise<ProductBody[]> =>
    expectSuccess<{ items: ProductBody[] }>(await ctx.request('GET', `/api/products${query}`, { token }), 200).items

const names = (products: ProductBody[]): string[] => products.map((product) => product.name).sort()

// ---- testes ----

describe('vitrine de várias lojas', () => {
    it('cada produto diz a sua loja, e a lista filtra por loja', async () => {
        assert.deepEqual(names(await listProducts()), ['Banana Prata', 'X-Burguer'])

        const doZe = await listProducts(`?storeId=${burguerDoZe.id}`)
        assert.deepEqual(names(doZe), ['X-Burguer'])
        assert.equal(doZe[0]?.storeId, burguerDoZe.id)

        const res = await ctx.request('GET', '/api/products?storeId=nao-e-um-id')
        assert.equal(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.storeId, 'Identificador inválido.')
    })

    it('loja pendente ou suspensa sai da vitrine; o ADMIN continua vendo', async () => {
        for (const status of [StoreStatus.PENDING, StoreStatus.SUSPENDED]) {
            ctx.repos.store.set(burguerDoZe.id, { status })

            assert.deepEqual(names(await listProducts()), ['Banana Prata'])
            expectError(await ctx.request('GET', `/api/products/${xBurguer.id}`), 404, ErrorCode.NOT_FOUND)
            const conflict = expectError(
                await quoteRequest([{ productId: xBurguer.id, quantity: 2 }]),
                409,
                ErrorCode.ITEMS_UNAVAILABLE
            )
            assert.equal(conflict.details?.[xBurguer.id], 'Produto indisponível.')

            assert.deepEqual(names(await listProducts('?includeHidden=true', adminToken)), ['Banana Prata', 'X-Burguer'])
            const seen = await ctx.request('GET', `/api/products/${xBurguer.id}`, { token: adminToken })
            assert.equal(expectSuccess<{ product: ProductBody }>(seen, 200).product.storeId, burguerDoZe.id)
        }
    })
})

describe('carrinho e entrega por loja', () => {
    it('o carrinho só tem itens de uma loja', async () => {
        const res = await quoteRequest([
            { productId: banana.id, quantity: 1 },
            { productId: xBurguer.id, quantity: 2 },
        ])
        const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(error.details?.items, 'O carrinho só pode ter itens de uma loja. Faça um pedido para cada loja.')
    })

    it('taxa de entrega, frete grátis e pedido mínimo são os da loja', async () => {
        // abaixo do mínimo de R$ 30
        const below = expectError(
            await quoteRequest([{ productId: xBurguer.id, quantity: 1 }]),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(below.details?.items, 'O pedido mínimo de Burguer do Zé é R$ 30,00, sem a entrega.')

        const two = await quoteOf([{ productId: xBurguer.id, quantity: 2 }])
        assert.deepEqual([two.subtotal, two.deliveryFee, two.total, two.freeDeliveryAbove], [50, 7, 57, null])
        assert.deepEqual(two.store, { id: burguerDoZe.id, slug: 'burguer-do-ze', name: 'Burguer do Zé' })

        // sem limite de frete grátis, a entrega é sempre cobrada
        assert.equal((await quoteOf([{ productId: xBurguer.id, quantity: 4 }])).deliveryFee, 7)

        // a loja principal segue com as regras de antes
        const primary = await quoteOf([{ productId: banana.id, quantity: 1 }])
        assert.deepEqual([primary.deliveryFee, primary.freeDeliveryAbove, primary.store.slug], [4.99, 60, 'mucurifood'])
    })

    it('loja fechada não recebe pedidos', async () => {
        ctx.repos.store.set(burguerDoZe.id, { isOpen: false })

        const quote = expectError(
            await quoteRequest([{ productId: xBurguer.id, quantity: 2 }]),
            409,
            ErrorCode.STORE_CLOSED
        )
        assert.equal(quote.message, 'Burguer do Zé está fechada agora. Tente mais tarde.')
        const order = await post('/api/orders', customer.accessToken, {
            items: [{ productId: xBurguer.id, quantity: 2 }],
            addressId,
            paymentMethod: 'CASH',
        })
        expectError(order, 409, ErrorCode.STORE_CLOSED)
        assert.equal((await ctx.repos.products.findById(xBurguer.id))?.stock, 50, 'nada sai do estoque')
    })
})

describe('pedidos por loja', () => {
    it('o pedido guarda a loja, e as listas filtram por ela', async () => {
        const doZe = await placeOrder(xBurguer.id, 2)
        // no pedido, a loja vem com o contato e o endereço de retirada
        assert.deepEqual(doZe.store, {
            id: burguerDoZe.id,
            slug: 'burguer-do-ze',
            name: 'Burguer do Zé',
            phone: '',
            pickupAddress: 'Avenida Central, 469, Centro - Mucuri/BA',
        })
        assert.deepEqual([doZe.deliveryFee, doZe.total], [7, 57])
        const principal = await placeOrder(banana.id, 1)
        assert.equal(principal.store.id, PRIMARY_STORE_ID)

        const page = (res: ApiResponse) => expectSuccess<{ items: OrderBody[]; total: number }>(res, 200)
        const ofZe = page(await ctx.request('GET', `/api/orders?storeId=${burguerDoZe.id}`, { token: adminToken }))
        assert.deepEqual(
            ofZe.items.map((order) => order.id),
            [doZe.id]
        )
        assert.equal(page(await ctx.request('GET', '/api/orders', { token: adminToken })).total, 2)
        const mine = page(
            await ctx.request('GET', `/api/orders/mine?storeId=${PRIMARY_STORE_ID}`, { token: customer.accessToken })
        )
        assert.deepEqual(
            mine.items.map((order) => order.id),
            [principal.id]
        )
    })

    it('só um entregador da loja do pedido pode recebê-lo', async () => {
        const order = await placeOrder(xBurguer.id, 2)
        expectSuccess(await post(`/api/orders/${order.id}/confirm`, adminToken), 200)

        // entregador da loja principal: para o pedido do Zé, ele não existe
        const outsider = await ctx.seedUser({ role: UserRole.ENTREGADOR })
        await ctx.repos.users.setAvailability(outsider.id, true)
        const refused = await post(`/api/orders/${order.id}/assign`, adminToken, { partnerId: outsider.id })
        assert.equal(expectError(refused, 400, ErrorCode.VALIDATION_ERROR).details?.partnerId, 'Entregador não encontrado.')

        const ownPartner = await ctx.seedUser({ role: UserRole.ENTREGADOR, storeId: burguerDoZe.id })
        await ctx.repos.users.setAvailability(ownPartner.id, true)
        const assigned = await post(`/api/orders/${order.id}/assign`, adminToken, { partnerId: ownPartner.id })
        assert.equal(expectSuccess<{ order: OrderBody }>(assigned, 200).order.status, 'ASSIGNED')
    })

    it('a rota sai do endereço da loja do pedido', async () => {
        const order = await placeOrder(xBurguer.id, 2)
        const res = await ctx.request('GET', `/api/orders/${order.id}/route`, { token: customer.accessToken })
        assert.equal(expectSuccess<{ route: { from: string } | null }>(res, 200).route?.from, 'store')
        assert.deepEqual(ctx.geo.routeCalls[ctx.geo.routeCalls.length - 1]?.from, PONTO_DO_ZE)

        // a loja principal ainda não cadastrou o endereço: sem rota até o entregador sair
        const principal = await placeOrder(banana.id, 1)
        const none = await ctx.request('GET', `/api/orders/${principal.id}/route`, { token: customer.accessToken })
        assert.equal(expectSuccess<{ route: unknown }>(none, 200).route, null)
    })
})

describe('cadastros do painel atual (transição)', () => {
    const newProduct = {
        name: 'Suco de Laranja',
        price: 8.5,
        image: 'https://cdn.exemplo.com/produtos/suco.jpg',
        category: 'bebidas',
    }

    it('produto sem loja vai para a loja principal; com loja, para ela', async () => {
        const create = (body: Record<string, unknown>) => post('/api/products', adminToken, { ...newProduct, ...body })

        const toPrimary = expectSuccess<{ product: ProductBody }>(await create({}), 201).product
        assert.equal(toPrimary.storeId, PRIMARY_STORE_ID)
        const toZe = expectSuccess<{ product: ProductBody }>(await create({ storeId: burguerDoZe.id }), 201).product
        assert.equal(toZe.storeId, burguerDoZe.id)

        const unknown = expectError(await create({ storeId: randomUUID() }), 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(unknown.details?.storeId, 'Loja não encontrada.')

        // o produto não muda de loja
        const moved = await ctx.request('PATCH', `/api/products/${toZe.id}`, {
            token: adminToken,
            body: { storeId: PRIMARY_STORE_ID },
        })
        expectError(moved, 400, ErrorCode.VALIDATION_ERROR)
    })

    it('entregador sem loja entrega para a loja principal; com loja, para ela', async () => {
        const partner = (email: string, body: Record<string, unknown> = {}) =>
            post('/api/users/delivery-partners', adminToken, {
                name: 'João Entregador',
                email,
                password: 'Entrega123',
                phone: '(33) 98888-7777',
                vehicleType: 'bike',
                ...body,
            })
        type UserBody = { user: { deliveryPartner: { storeId: string } | null } }

        const toPrimary = expectSuccess<UserBody>(await partner('joao@entregas.com'), 201).user
        assert.equal(toPrimary.deliveryPartner?.storeId, PRIMARY_STORE_ID)
        const toZe = expectSuccess<UserBody>(await partner('maria@entregas.com', { storeId: burguerDoZe.id }), 201).user
        assert.equal(toZe.deliveryPartner?.storeId, burguerDoZe.id)

        const unknown = await partner('ana@entregas.com', { storeId: randomUUID() })
        assert.equal(expectError(unknown, 400, ErrorCode.VALIDATION_ERROR).details?.storeId, 'Loja não encontrada.')
        assert.equal(await ctx.repos.users.findByEmail('ana@entregas.com'), null, 'a conta não é criada')
    })
})

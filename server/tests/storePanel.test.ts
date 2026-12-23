import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { StoreStatus } from '../src/enums/StoreStatus.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product, Store } from '../src/generated/prisma/client.js'
import type { UserWithProfile } from '../src/types/auth.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import {
    expectError,
    expectSuccess,
    startTestApp,
    TEST_PASSWORD,
    type ApiResponse,
    type Session,
    type TestContext,
} from './support/testApp.js'

// Painel do lojista: cada LOJISTA só alcança a própria loja (produtos, pedidos,
// entregadores e dados da loja); o que é de outra loja responde 404, como se
// não existisse. O ADMIN da plataforma alcança todas.

interface ProductBody {
    id: string
    storeId: string
    name: string
}

interface OrderBody {
    id: string
    status: string
    store: { id: string }
    customer: { name: string; phone: string; email: string | null }
    statusHistory: { status: string; actorRole: string | null }[]
}

interface UserBody {
    id: string
    role: UserRole
    isActive: boolean
    deliveryPartner: { storeId: string } | null
    storeManager: { storeId: string } | null
}

interface PanelStoreBody {
    id: string
    slug: string
    name: string
    category: string
    status: StoreStatus
    isOpen: boolean
    deliveryFee: number
    freeDeliveryAbove: number | null
    minOrder: number
    location: { address: string; lat: number; lng: number } | null
}

let ctx: TestContext
let admin: Session
let customer: Session
let addressId: string
// loja A: a principal; loja B: Burguer do Zé
let lojaB: Store
let lojistaA: Session
let lojistaB: Session & { record: UserWithProfile }
let partnerA: UserWithProfile
let partnerB: UserWithProfile
let produtoA: Product
let produtoB: Product
let produtoBOculto: Product
let pedidoA: OrderBody
let pedidoB: OrderBody

beforeEach(async () => {
    ctx = await startTestApp()
    lojaB = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé', minOrderCents: 0 })

    admin = await ctx.loginAs(UserRole.ADMIN)
    customer = await ctx.loginAs(UserRole.CLIENTE)
    lojistaA = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
    lojistaB = await ctx.loginAs(UserRole.LOJISTA, { storeId: lojaB.id })
    partnerA = await availablePartner(PRIMARY_STORE_ID)
    partnerB = await availablePartner(lojaB.id)

    produtoA = await seedProduct(PRIMARY_STORE_ID, 'Banana Prata')
    produtoB = await seedProduct(lojaB.id, 'X-Burguer')
    produtoBOculto = await seedProduct(lojaB.id, 'X-Especial', false)

    addressId = await createAddress()
    pedidoA = await placeOrder(produtoA.id)
    pedidoB = await placeOrder(produtoB.id)
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const seedProduct = (storeId: string, name: string, isActive = true) =>
    ctx.repos.products.create({
        storeId,
        name,
        description: '',
        priceCents: 2500,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/produto.jpg',
        unit: 'un',
        stock: 50,
        isOrganic: false,
        isActive,
        searchText: name.toLowerCase(),
    })

async function availablePartner(storeId: string): Promise<UserWithProfile> {
    const partner = await ctx.seedUser({ role: UserRole.ENTREGADOR, storeId })
    return ctx.repos.users.setAvailability(partner.id, true)
}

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

async function placeOrder(productId: string): Promise<OrderBody> {
    const res = await ctx.request('POST', '/api/orders', {
        token: customer.accessToken,
        body: { items: [{ productId, quantity: 1 }], addressId, paymentMethod: 'CASH' },
    })
    return expectSuccess<{ order: OrderBody }>(res, 201).order
}

const call = (method: string, path: string, token: string, body?: unknown): Promise<ApiResponse> =>
    ctx.request(method, path, { token, body })

const notFound = (res: ApiResponse) => expectError(res, 404, ErrorCode.NOT_FOUND)
const forbidden = (res: ApiResponse) => expectError(res, 403, ErrorCode.FORBIDDEN)

const productNames = async (path: string, token: string): Promise<string[]> =>
    expectSuccess<{ items: ProductBody[] }>(await call('GET', path, token), 200)
        .items.map((product) => product.name)
        .sort()

const newPartnerBody = (email: string, extra: Record<string, unknown> = {}) => ({
    name: 'Entregador Novo',
    email,
    password: TEST_PASSWORD,
    phone: '(73) 99999-0000',
    vehicleType: 'bike',
    ...extra,
})

// ---- testes ----

describe('lojista: conta e perfil', () => {
    it('o perfil do lojista traz a loja dele', async () => {
        const user = lojistaB.user as unknown as UserBody
        assert.equal(user.role, UserRole.LOJISTA)
        assert.deepEqual(user.storeManager, { storeId: lojaB.id })
        assert.equal(user.deliveryPartner, null)
    })

    it('só o ADMIN cria contas de lojista, e só para uma loja que existe', async () => {
        const body = { name: 'Atendente', email: 'atendente@burguer.com', password: TEST_PASSWORD, phone: '(73) 98888-0000' }
        forbidden(await call('POST', '/api/users/store-managers', lojistaB.accessToken, { ...body, storeId: lojaB.id }))
        forbidden(await call('POST', '/api/users/store-managers', customer.accessToken, { ...body, storeId: lojaB.id }))
        const unknown = expectError(
            await call('POST', '/api/users/store-managers', admin.accessToken, {
                ...body,
                storeId: '00000000-0000-4000-8000-000000000000',
            }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(unknown.details?.storeId, 'Loja não encontrada.')

        const created = expectSuccess<{ user: UserBody }>(
            await call('POST', '/api/users/store-managers', admin.accessToken, { ...body, storeId: lojaB.id }),
            201
        ).user
        assert.equal(created.role, UserRole.LOJISTA)
        assert.deepEqual(created.storeManager, { storeId: lojaB.id })

        // o novo login entra direto na loja
        const session = await ctx.login(body.email)
        expectSuccess(await call('GET', `/api/stores/${lojaB.id}`, session.accessToken), 200)
        notFound(await call('GET', `/api/stores/${PRIMARY_STORE_ID}`, session.accessToken))
    })

    it('o lojista não cria administradores nem lista as lojas da plataforma', async () => {
        forbidden(
            await call('POST', '/api/users/admins', lojistaB.accessToken, {
                name: 'Intruso',
                email: 'intruso@teste.com',
                password: TEST_PASSWORD,
            })
        )
        forbidden(await call('GET', '/api/stores', lojistaB.accessToken))
        forbidden(await call('POST', '/api/stores', lojistaB.accessToken, { name: 'Outra', category: 'lanchonetes', deliveryFee: 5 }))
        forbidden(await call('GET', `/api/users/${partnerB.id}`, lojistaB.accessToken))
    })
})

describe('lojista: produtos só da loja dele', () => {
    it('vê os ocultos só da própria loja; pedir outra loja é 404', async () => {
        assert.deepEqual(await productNames('/api/products?includeHidden=true', lojistaB.accessToken), [
            'X-Burguer',
            'X-Especial',
        ])
        notFound(await call('GET', `/api/products?includeHidden=true&storeId=${PRIMARY_STORE_ID}`, lojistaB.accessToken))
        // na vitrine (sem includeHidden) ele vê o que qualquer cliente vê
        assert.deepEqual(await productNames('/api/products', lojistaB.accessToken), ['Banana Prata', 'X-Burguer'])
        // cliente continua sem acesso aos ocultos
        forbidden(await call('GET', '/api/products?includeHidden=true', customer.accessToken))
    })

    it('abre o produto oculto da loja dele, mas não o de outra', async () => {
        expectSuccess(await call('GET', `/api/products/${produtoBOculto.id}`, lojistaB.accessToken), 200)
        notFound(await call('GET', `/api/products/${produtoBOculto.id}`, lojistaA.accessToken))
    })

    it('cria sempre na loja dele; informar outra loja é 404', async () => {
        const body = {
            name: 'X-Salada',
            price: 22,
            image: 'https://cdn.exemplo.com/x-salada.jpg',
            unit: 'un',
            stock: 10,
        }
        const created = expectSuccess<{ product: ProductBody }>(
            await call('POST', '/api/products', lojistaB.accessToken, body),
            201
        ).product
        assert.equal(created.storeId, lojaB.id)

        notFound(await call('POST', '/api/products', lojistaB.accessToken, { ...body, storeId: PRIMARY_STORE_ID }))
    })

    it('edita só os produtos da loja dele', async () => {
        const stockBefore = (await ctx.repos.products.findById(produtoA.id))?.stock
        notFound(await call('PATCH', `/api/products/${produtoA.id}`, lojistaB.accessToken, { stock: 0 }))
        assert.equal((await ctx.repos.products.findById(produtoA.id))?.stock, stockBefore)

        const updated = expectSuccess<{ product: { stock: number } }>(
            await call('PATCH', `/api/products/${produtoB.id}`, lojistaB.accessToken, { stock: 7 }),
            200
        ).product
        assert.equal(updated.stock, 7)
    })
})

describe('lojista: pedidos só da loja dele', () => {
    it('a lista traz só os pedidos da loja dele; pedir outra loja é 404', async () => {
        const list = expectSuccess<{ items: OrderBody[] }>(await call('GET', '/api/orders', lojistaB.accessToken), 200)
        assert.deepEqual(
            list.items.map((order) => order.id),
            [pedidoB.id]
        )
        notFound(await call('GET', `/api/orders?storeId=${PRIMARY_STORE_ID}`, lojistaB.accessToken))
    })

    it('abre os pedidos da loja dele, com nome e telefone do cliente, sem o e-mail', async () => {
        const order = expectSuccess<{ order: OrderBody }>(
            await call('GET', `/api/orders/${pedidoB.id}`, lojistaB.accessToken),
            200
        ).order
        assert.equal(order.customer.name, customer.user.name)
        assert.notEqual(order.customer.phone, '')
        assert.equal(order.customer.email, null)

        notFound(await call('GET', `/api/orders/${pedidoA.id}`, lojistaB.accessToken))
        notFound(await call('GET', `/api/orders/${pedidoA.id}/route`, lojistaB.accessToken))
    })

    it('confirma e atribui só pedidos da loja dele, e só a entregadores dela', async () => {
        notFound(await call('POST', `/api/orders/${pedidoA.id}/confirm`, lojistaB.accessToken))
        assert.equal((await ctx.repos.orders.findById(pedidoA.id))?.status, 'PENDING')

        const confirmed = expectSuccess<{ order: OrderBody }>(
            await call('POST', `/api/orders/${pedidoB.id}/confirm`, lojistaB.accessToken),
            200
        ).order
        assert.equal(confirmed.status, 'CONFIRMED')
        // a linha do tempo registra que foi a loja (o lojista)
        assert.equal(confirmed.statusHistory[confirmed.statusHistory.length - 1]?.actorRole, UserRole.LOJISTA)

        const otherStorePartner = expectError(
            await call('POST', `/api/orders/${pedidoB.id}/assign`, lojistaB.accessToken, { partnerId: partnerA.id }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(otherStorePartner.details?.partnerId, 'Entregador não encontrado.')

        const assigned = expectSuccess<{ order: OrderBody }>(
            await call('POST', `/api/orders/${pedidoB.id}/assign`, lojistaB.accessToken, { partnerId: partnerB.id }),
            200
        ).order
        assert.equal(assigned.status, 'ASSIGNED')

        notFound(await call('POST', `/api/orders/${pedidoA.id}/assign`, lojistaB.accessToken, { partnerId: partnerB.id }))
    })

    it('cancela só pedidos da loja dele, informando o motivo', async () => {
        notFound(await call('POST', `/api/orders/${pedidoA.id}/cancel`, lojistaB.accessToken, { reason: 'Sem pão' }))
        expectError(await call('POST', `/api/orders/${pedidoB.id}/cancel`, lojistaB.accessToken, {}), 400, ErrorCode.VALIDATION_ERROR)

        const cancelled = expectSuccess<{ order: OrderBody }>(
            await call('POST', `/api/orders/${pedidoB.id}/cancel`, lojistaB.accessToken, { reason: 'Acabou o pão' }),
            200
        ).order
        assert.equal(cancelled.status, 'CANCELLED')
        assert.equal((await ctx.repos.orders.findById(pedidoA.id))?.status, 'PENDING')
    })

    it('o estorno do Mercado Pago fica só com o ADMIN', async () => {
        forbidden(await call('POST', `/api/orders/${pedidoB.id}/refund`, lojistaB.accessToken))
    })
})

describe('lojista: entregadores só da loja dele', () => {
    it('lista só os entregadores da loja dele', async () => {
        const list = expectSuccess<{ items: UserBody[] }>(await call('GET', '/api/users', lojistaB.accessToken), 200)
        assert.deepEqual(
            list.items.map((user) => user.id),
            [partnerB.id]
        )
        forbidden(await call('GET', '/api/users?role=CLIENTE', lojistaB.accessToken))
        forbidden(await call('GET', '/api/users?role=LOJISTA', lojistaB.accessToken))
        notFound(await call('GET', `/api/users?role=ENTREGADOR&storeId=${PRIMARY_STORE_ID}`, lojistaB.accessToken))
    })

    it('cria entregadores sempre na loja dele', async () => {
        const created = expectSuccess<{ user: UserBody }>(
            await call('POST', '/api/users/delivery-partners', lojistaB.accessToken, newPartnerBody('novo@burguer.com')),
            201
        ).user
        assert.equal(created.deliveryPartner?.storeId, lojaB.id)

        notFound(
            await call(
                'POST',
                '/api/users/delivery-partners',
                lojistaB.accessToken,
                newPartnerBody('outro@burguer.com', { storeId: PRIMARY_STORE_ID })
            )
        )
    })

    it('edita e desativa só os entregadores da loja dele', async () => {
        notFound(await call('PATCH', `/api/users/delivery-partners/${partnerA.id}`, lojistaB.accessToken, { name: 'Trocado' }))
        expectSuccess(await call('PATCH', `/api/users/delivery-partners/${partnerB.id}`, lojistaB.accessToken, { name: 'Zé Moto' }), 200)

        // outras contas (entregador de outra loja, cliente, outro lojista) não existem para ele
        for (const target of [partnerA.id, customer.user.id, lojistaA.user.id]) {
            notFound(await call('PATCH', `/api/users/${target}/status`, lojistaB.accessToken, { isActive: false }))
        }
        assert.equal(ctx.repos.users.snapshot(partnerA.id).isActive, true)

        const deactivated = expectSuccess<{ user: UserBody }>(
            await call('PATCH', `/api/users/${partnerB.id}/status`, lojistaB.accessToken, { isActive: false }),
            200
        ).user
        assert.equal(deactivated.isActive, false)
    })
})

describe('lojista: dados da própria loja', () => {
    it('lê a loja dele; outra loja e id malformado são 404', async () => {
        const store = expectSuccess<{ store: PanelStoreBody }>(
            await call('GET', `/api/stores/${lojaB.id}`, lojistaB.accessToken),
            200
        ).store
        assert.equal(store.name, 'Burguer do Zé')
        assert.equal(store.deliveryFee, 4.99)

        notFound(await call('GET', `/api/stores/${PRIMARY_STORE_ID}`, lojistaB.accessToken))
        notFound(await call('GET', '/api/stores/nao-e-um-id', lojistaB.accessToken))
    })

    it('muda entrega, pedido mínimo e abre/fecha; fechada não recebe pedido', async () => {
        const store = expectSuccess<{ store: PanelStoreBody }>(
            await call('PATCH', `/api/stores/${lojaB.id}`, lojistaB.accessToken, {
                deliveryFee: 6,
                freeDeliveryAbove: null,
                minOrder: 20,
                isOpen: false,
            }),
            200
        ).store
        assert.equal(store.deliveryFee, 6)
        assert.equal(store.freeDeliveryAbove, null)
        assert.equal(store.minOrder, 20)
        assert.equal(store.isOpen, false)

        const quote = await call('POST', '/api/orders/quote', customer.accessToken, {
            items: [{ productId: produtoB.id, quantity: 1 }],
        })
        expectError(quote, 409, ErrorCode.STORE_CLOSED)

        notFound(await call('PATCH', `/api/stores/${PRIMARY_STORE_ID}`, lojistaB.accessToken, { isOpen: false }))
        assert.equal(ctx.repos.store.snapshot(PRIMARY_STORE_ID)?.isOpen, true)
    })

    it('troca a categoria da loja, e os produtos dela acompanham', async () => {
        const inCategory = (category: string) => productNames(`/api/products?category=${category}`, customer.accessToken)
        assert.ok((await inCategory('lanchonetes')).includes('X-Burguer'))

        const store = expectSuccess<{ store: PanelStoreBody }>(
            await call('PATCH', `/api/stores/${lojaB.id}`, lojistaB.accessToken, { category: 'restaurantes' }),
            200
        ).store
        assert.equal(store.category, 'restaurantes')
        assert.deepEqual(await inCategory('restaurantes'), ['X-Burguer'])
        assert.ok(!(await inCategory('lanchonetes')).includes('X-Burguer'))

        const res = await call('PATCH', `/api/stores/${lojaB.id}`, lojistaB.accessToken, { category: 'bebidas' })
        assert.ok(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.category)
    })

    it('não muda a situação na vitrine nem o link da loja', async () => {
        for (const body of [{ status: StoreStatus.ACTIVE }, { slug: 'outro-link' }]) {
            expectError(await call('PATCH', `/api/stores/${lojaB.id}`, lojistaB.accessToken, body), 400, ErrorCode.VALIDATION_ERROR)
        }
    })

    it('cadastra o endereço da loja dele, e não o de outra', async () => {
        const location = {
            address: 'Avenida Central, 469, Centro',
            city: 'Mucuri',
            state: 'BA',
            zip: '45930-000',
            lat: -18.0861,
            lng: -39.5512,
        }
        const store = expectSuccess<{ store: PanelStoreBody }>(
            await call('PUT', `/api/stores/${lojaB.id}/location`, lojistaB.accessToken, location),
            200
        ).store
        assert.equal(store.location?.address, location.address)

        notFound(await call('PUT', `/api/stores/${PRIMARY_STORE_ID}/location`, lojistaB.accessToken, location))
        // a rota antiga, da loja principal, continua só do ADMIN
        forbidden(await call('PUT', '/api/store', lojistaA.accessToken, location))
    })
})

describe('ADMIN da plataforma no painel das lojas', () => {
    it('cria lojas fechadas e fora da vitrine, com link tirado do nome', async () => {
        const body = { name: 'Pão & Cia Lanches', category: 'lanchonetes', deliveryFee: 5, minOrder: 20 }
        const first = expectSuccess<{ store: PanelStoreBody }>(await call('POST', '/api/stores', admin.accessToken, body), 201)
            .store
        assert.equal(first.slug, 'pao-cia-lanches')
        assert.equal(first.category, 'lanchonetes')
        assert.equal(first.status, StoreStatus.PENDING)
        assert.equal(first.isOpen, false)
        assert.equal(first.freeDeliveryAbove, null)
        assert.equal(first.minOrder, 20)

        const second = expectSuccess<{ store: PanelStoreBody }>(await call('POST', '/api/stores', admin.accessToken, body), 201)
            .store
        assert.equal(second.slug, 'pao-cia-lanches-2')

        const stores = expectSuccess<{ stores: PanelStoreBody[] }>(await call('GET', '/api/stores', admin.accessToken), 200)
            .stores
        assert.deepEqual(
            stores.map((store) => store.slug),
            ['mucurifood', 'burguer-do-ze', 'pao-cia-lanches', 'pao-cia-lanches-2']
        )
    })

    it('valida os dados da loja nova', async () => {
        const error = expectError(
            await call('POST', '/api/stores', admin.accessToken, { name: 'X', deliveryFee: -1 }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.ok(error.details?.name)
        assert.ok(error.details?.category)
        assert.ok(error.details?.deliveryFee)
    })

    it('vê e cuida de qualquer loja, filtrando pela loja escolhida', async () => {
        const orders = expectSuccess<{ items: OrderBody[] }>(
            await call('GET', `/api/orders?storeId=${lojaB.id}`, admin.accessToken),
            200
        ).items
        assert.deepEqual(
            orders.map((order) => order.id),
            [pedidoB.id]
        )

        const partners = expectSuccess<{ items: UserBody[] }>(
            await call('GET', `/api/users?role=ENTREGADOR&storeId=${lojaB.id}`, admin.accessToken),
            200
        ).items
        assert.deepEqual(
            partners.map((user) => user.id),
            [partnerB.id]
        )

        assert.deepEqual(await productNames(`/api/products?includeHidden=true&storeId=${lojaB.id}`, admin.accessToken), [
            'X-Burguer',
            'X-Especial',
        ])

        expectSuccess(await call('PATCH', `/api/stores/${lojaB.id}`, admin.accessToken, { isOpen: false }), 200)
        expectSuccess(await call('POST', `/api/orders/${pedidoA.id}/confirm`, admin.accessToken), 200)
    })

    it('produtos de uma loja nova (pendente) não aparecem na vitrine, mas aparecem no painel dela', async () => {
        const store = expectSuccess<{ store: PanelStoreBody }>(
            await call('POST', '/api/stores', admin.accessToken, {
                name: 'Açaí da Praia',
                category: 'acaiterias',
                deliveryFee: 3,
            }),
            201
        ).store
        const lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: store.id })
        expectSuccess(
            await call('POST', '/api/products', lojista.accessToken, {
                name: 'Açaí 500 ml',
                price: 18,
                image: 'https://cdn.exemplo.com/acai.jpg',
                unit: 'un',
                stock: 20,
            }),
            201
        )

        assert.deepEqual(await productNames('/api/products?includeHidden=true', lojista.accessToken), ['Açaí 500 ml'])
        assert.ok(!(await productNames('/api/products', customer.accessToken)).includes('Açaí 500 ml'))
    })
})

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { StoreStatus } from '../src/enums/StoreStatus.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Store } from '../src/generated/prisma/client.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import { expectError, expectSuccess, startTestApp, type TestContext } from './support/testApp.js'

// Etapa 4: a vitrine do cliente. As rotas públicas /api/showcase mostram só as
// lojas aprovadas (ACTIVE), e cada produto traz a loja dele.

interface ShowcaseStoreBody {
    id: string
    slug: string
    name: string
    logo: string
    isOpen: boolean
    deliveryFee: number
    freeDeliveryAbove: number | null
    minOrder: number
    address: { address: string; city: string; state: string } | null
    [key: string]: unknown
}

interface ProductBody {
    id: string
    name: string
    storeId: string
    store: { id: string; slug: string; name: string; isOpen: boolean }
}

let ctx: TestContext
let burguer: Store

const LOCATION = {
    address: 'Rua Severino Vieira, 45, Centro',
    city: 'Mucuri',
    state: 'BA',
    zip: '45930000',
    lat: -18.0878,
    lng: -39.5514,
}

beforeEach(async () => {
    ctx = await startTestApp()
    burguer = ctx.repos.store.add({
        slug: 'burguer-do-ze',
        name: 'Burguer do Zé',
        isOpen: false,
        deliveryFeeCents: 350,
        freeDeliveryAboveCents: null,
        minOrderCents: 2000,
        logo: 'https://cdn.exemplo.com/burguer.png',
        ...LOCATION,
    })
    ctx.repos.store.add({ slug: 'acai-da-praia', name: 'Açaí da Praia' })
    ctx.repos.store.add({ slug: 'pastel-pendente', name: 'Pastel Pendente', status: StoreStatus.PENDING })
    ctx.repos.store.add({ slug: 'lanche-suspenso', name: 'Lanche Suspenso', status: StoreStatus.SUSPENDED })
    ctx.repos.store.add({ slug: 'pizza-recusada', name: 'Pizza Recusada', status: StoreStatus.REJECTED })
})

afterEach(async () => {
    await ctx.close()
})

const seedProduct = (storeId: string, name: string) =>
    ctx.repos.products.create({
        storeId,
        name,
        description: '',
        priceCents: 2500,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/produto.jpg',
        category: 'lanches',
        unit: 'un',
        stock: 10,
        isOrganic: false,
        isActive: true,
        searchText: name.toLowerCase(),
    })

const showcase = async () =>
    expectSuccess<{ stores: ShowcaseStoreBody[] }>(await ctx.request('GET', '/api/showcase/stores'), 200).stores

describe('lojas da vitrine: GET /api/showcase/stores', () => {
    it('lista só as aprovadas, as abertas primeiro e depois pelo nome', async () => {
        const stores = await showcase()
        assert.deepEqual(
            stores.map((store) => store.name),
            ['Açaí da Praia', 'MucuriFood', 'Burguer do Zé']
        )
    })

    it('traz o que o cliente precisa, em reais, sem a situação nem as coordenadas', async () => {
        const store = (await showcase()).find((candidate) => candidate.id === burguer.id)
        assert.ok(store)
        assert.equal(store.slug, 'burguer-do-ze')
        assert.equal(store.logo, 'https://cdn.exemplo.com/burguer.png')
        assert.equal(store.isOpen, false)
        assert.equal(store.deliveryFee, 3.5)
        assert.equal(store.freeDeliveryAbove, null)
        assert.equal(store.minOrder, 20)
        assert.deepEqual(store.address, { address: LOCATION.address, city: 'Mucuri', state: 'BA' })
        for (const hidden of ['status', 'statusReason', 'statusChangedAt', 'lat', 'lng', 'zip']) {
            assert.equal(hidden in store, false, `${hidden} não deveria aparecer na vitrine`)
        }
        assert.equal((await showcase()).find((candidate) => candidate.id === PRIMARY_STORE_ID)?.address, null)
    })

    it('não pede login', async () => {
        const res = await ctx.request('GET', '/api/showcase/stores')
        assert.equal(res.status, 200)
    })
})

describe('uma loja da vitrine: GET /api/showcase/stores/:slug', () => {
    it('acha a loja aprovada pelo link', async () => {
        const store = expectSuccess<{ store: ShowcaseStoreBody }>(
            await ctx.request('GET', '/api/showcase/stores/burguer-do-ze'),
            200
        ).store
        assert.equal(store.id, burguer.id)
        assert.equal(store.name, 'Burguer do Zé')
    })

    it('loja fora da vitrine, inexistente ou com link malformado responde 404', async () => {
        for (const slug of ['pastel-pendente', 'lanche-suspenso', 'pizza-recusada', 'nao-existe', 'Burguer', 'a--b']) {
            expectError(await ctx.request('GET', `/api/showcase/stores/${slug}`), 404, ErrorCode.NOT_FOUND)
        }
    })
})

describe('a loja de cada produto', () => {
    it('a lista e o produto trazem a loja dele, com o aberta/fechada', async () => {
        const product = await seedProduct(burguer.id, 'X-Burguer')
        await seedProduct(PRIMARY_STORE_ID, 'Banana Prata')

        const items = expectSuccess<{ items: ProductBody[] }>(await ctx.request('GET', '/api/products'), 200).items
        const byName = new Map(items.map((item) => [item.name, item.store]))
        assert.deepEqual(byName.get('X-Burguer'), {
            id: burguer.id,
            slug: 'burguer-do-ze',
            name: 'Burguer do Zé',
            isOpen: false,
        })
        assert.equal(byName.get('Banana Prata')?.slug, 'mucurifood')

        const one = expectSuccess<{ product: ProductBody }>(
            await ctx.request('GET', `/api/products/${product.id}`),
            200
        ).product
        assert.equal(one.store.name, 'Burguer do Zé')
    })

    it('a lista de uma loja só traz os produtos dela', async () => {
        await seedProduct(burguer.id, 'X-Burguer')
        await seedProduct(PRIMARY_STORE_ID, 'Banana Prata')
        const items = expectSuccess<{ items: ProductBody[] }>(
            await ctx.request('GET', `/api/products?storeId=${burguer.id}`),
            200
        ).items
        assert.deepEqual(
            items.map((item) => item.name),
            ['X-Burguer']
        )
    })

    it('o produto criado e o editado no painel também trazem a loja', async () => {
        const lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: burguer.id })
        const created = expectSuccess<{ product: ProductBody }>(
            await ctx.request('POST', '/api/products', {
                token: lojista.accessToken,
                body: {
                    name: 'X-Salada',
                    description: '',
                    price: 22,
                    image: 'https://cdn.exemplo.com/salada.jpg',
                    category: 'lanches',
                    unit: 'un',
                    stock: 5,
                },
            }),
            201
        ).product
        assert.equal(created.store.slug, 'burguer-do-ze')

        const updated = expectSuccess<{ product: ProductBody }>(
            await ctx.request('PATCH', `/api/products/${created.id}`, {
                token: lojista.accessToken,
                body: { stock: 7 },
            }),
            200
        ).product
        assert.equal(updated.store.id, burguer.id)
    })
})

describe('logo da loja no painel', () => {
    it('o lojista salva e apaga o logo; precisa ser um link http(s)', async () => {
        const lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: burguer.id })
        const save = (logo: string) =>
            ctx.request('PATCH', `/api/stores/${burguer.id}`, { token: lojista.accessToken, body: { logo } })

        const saved = expectSuccess<{ store: { logo: string } }>(await save('https://cdn.exemplo.com/novo.png'), 200)
        assert.equal(saved.store.logo, 'https://cdn.exemplo.com/novo.png')
        expectError(await save('javascript:alert(1)'), 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(expectSuccess<{ store: { logo: string } }>(await save(''), 200).store.logo, '')
    })
})

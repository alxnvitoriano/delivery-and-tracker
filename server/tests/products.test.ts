import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import type { StoreCategory } from '../src/enums/StoreCategory.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import { ORIGINAL_PRICE_MESSAGE } from '../src/validators/product.validator.js'
import { expectError, expectSuccess, startTestApp, type TestContext } from './support/testApp.js'

let ctx: TestContext
let adminToken: string

beforeEach(async () => {
    ctx = await startTestApp()
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
})

afterEach(async () => {
    await ctx.close()
})

interface ProductBody {
    id: string
    name: string
    description: string
    price: number
    originalPrice: number | null
    discount: number
    image: string
    category: string
    unit: string
    isAvailable: boolean
    isOrganic: boolean
    isActive: boolean
    rating: number
    reviewCount: number
    createdAt: string
    updatedAt: string
}

interface ProductPageBody {
    items: ProductBody[]
    total: number
    page: number
    limit: number
}

const banana = {
    name: 'Banana Prata',
    description: 'Cacho com cerca de 1 kg',
    price: 6.9,
    image: 'https://cdn.exemplo.com/produtos/banana.jpg',
    unit: '1kg',
    isAvailable: true,
    isOrganic: true,
}

const createProduct = async (overrides: Record<string, unknown> = {}): Promise<ProductBody> => {
    const res = await ctx.request('POST', '/api/products', { token: adminToken, body: { ...banana, ...overrides } })
    return expectSuccess<{ product: ProductBody }>(res, 201).product
}

// a categoria é da loja: para ter produtos de outra, é preciso outra loja
const addStore = (name: string, category: StoreCategory): string =>
    ctx.repos.store.add({ slug: category, name, category }).id

const listProducts = async (query = '', token?: string): Promise<ProductPageBody> =>
    expectSuccess<ProductPageBody>(await ctx.request('GET', `/api/products${query}`, { token }), 200)

const sortedNames = (page: ProductPageBody): string[] => page.items.map((product) => product.name).sort()

describe('POST /api/products', () => {
    it('ADMIN cria um produto: preços em reais viram centavos no banco e voltam iguais', async () => {
        const product = await createProduct({ price: 19.99, originalPrice: 24.9 })

        assert.equal(product.name, 'Banana Prata')
        assert.equal(product.price, 19.99)
        assert.equal(product.originalPrice, 24.9)
        assert.equal(product.discount, 20) // 1 - 19,99/24,90 = 19,7%
        assert.equal(product.isActive, true)
        assert.equal(product.rating, 0)
        assert.equal(product.reviewCount, 0)
        assert.equal('searchText' in product, false)

        const stored = await ctx.repos.products.findById(product.id)
        assert.equal(stored?.priceCents, 1999)
        assert.equal(stored?.originalPriceCents, 2490)
        assert.equal(stored?.searchText, 'banana prata cacho com cerca de 1 kg')
    })

    it('aplica os padrões dos campos opcionais', async () => {
        const product = await createProduct({
            description: undefined,
            unit: undefined,
            isAvailable: undefined,
            isOrganic: undefined,
        })

        assert.equal(product.description, '')
        assert.equal(product.unit, 'un')
        assert.equal(product.isAvailable, true)
        assert.equal(product.isOrganic, false)
        assert.equal(product.originalPrice, null)
        assert.equal(product.discount, 0)
    })

    it('exige login de ADMIN', async () => {
        expectError(await ctx.request('POST', '/api/products', { body: banana }), 401, ErrorCode.UNAUTHENTICATED)

        for (const role of [UserRole.CLIENTE, UserRole.ENTREGADOR]) {
            const { accessToken } = await ctx.loginAs(role)
            const res = await ctx.request('POST', '/api/products', { token: accessToken, body: banana })
            expectError(res, 403, ErrorCode.FORBIDDEN)
        }
        assert.equal(await ctx.repos.products.count(), 0)
    })

    it('lista todos os campos obrigatórios que faltam', async () => {
        const res = await ctx.request('POST', '/api/products', { token: adminToken, body: {} })
        const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)

        assert.equal(error.message, 'Por favor, preencha todos os campos!')
        assert.deepEqual(Object.keys(error.details ?? {}).sort(), ['image', 'name', 'price'])
    })

    const invalidBodies: Array<[string, Record<string, unknown>, string]> = [
        ['preço com 3 casas decimais', { price: 10.999 }, 'price'],
        ['preço zero', { price: 0 }, 'price'],
        ['preço como texto', { price: '10' }, 'price'],
        ['preço original igual ao de venda', { price: 10, originalPrice: 10 }, 'originalPrice'],
        ['preço original menor que o de venda', { price: 10, originalPrice: 9.99 }, 'originalPrice'],
        ['categoria no produto (ela é da loja)', { category: 'lanchonetes' }, 'category'],
        ['imagem sem http(s)', { image: 'javascript:alert(1)' }, 'image'],
        ['disponível como número', { isAvailable: 1 }, 'isAvailable'],
        ['quantidade em estoque (não existe mais)', { stock: 10 }, 'stock'],
        ['orgânico como texto', { isOrganic: 'sim' }, 'isOrganic'],
        ['nome curto demais', { name: 'A' }, 'name'],
        ['nota definida pelo admin', { rating: 5 }, 'rating'],
    ]

    for (const [label, overrides, field] of invalidBodies) {
        it(`rejeita ${label}`, async () => {
            const res = await ctx.request('POST', '/api/products', {
                token: adminToken,
                body: { ...banana, ...overrides },
            })
            const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)
            assert.ok(error.details?.[field], `esperado erro em ${field}: ${JSON.stringify(error.details)}`)
        })
    }

    it('explica a regra do preço original', async () => {
        const res = await ctx.request('POST', '/api/products', {
            token: adminToken,
            body: { ...banana, price: 10, originalPrice: 8 },
        })
        assert.equal(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.originalPrice, ORIGINAL_PRICE_MESSAGE)
    })
})

describe('GET /api/products', () => {
    it('mostra só os ativos, do mais novo para o mais antigo, com paginação', async () => {
        await createProduct({ name: 'Primeiro' })
        await createProduct({ name: 'Segundo' })
        await createProduct({ name: 'Oculto', isActive: false })

        const all = await listProducts()
        assert.deepEqual(
            all.items.map((product) => product.name),
            ['Segundo', 'Primeiro']
        )
        assert.equal(all.total, 2)
        assert.equal(all.page, 1)
        assert.equal(all.limit, 20)

        const secondPage = await listProducts('?page=2&limit=1')
        assert.deepEqual(
            secondPage.items.map((product) => product.name),
            ['Primeiro']
        )
        assert.equal(secondPage.total, 2)
    })

    it('filtra por categoria, orgânico, disponibilidade, promoção e faixa de preço', async () => {
        const acaiteria = addStore('Açaí da Praia', 'acaiterias')
        const restaurante = addStore('Cantina', 'restaurantes')
        await createProduct({ name: 'Banana', price: 6.9, isOrganic: true })
        await createProduct({ name: 'Leite', storeId: acaiteria, price: 5.49, isOrganic: false, isAvailable: false })
        await createProduct({
            name: 'Queijo',
            storeId: acaiteria,
            price: 39.9,
            originalPrice: 49.9,
            isOrganic: false,
        })
        await createProduct({ name: 'Suco', storeId: restaurante, price: 8.5, isOrganic: false })

        const cases: Array<[string, string[]]> = [
            ['?category=lanchonetes', ['Banana']],
            ['?category=acaiterias', ['Leite', 'Queijo']],
            ['?category=restaurantes', ['Suco']],
            ['?organic=true', ['Banana']],
            ['?available=false', ['Leite']],
            ['?available=true', ['Banana', 'Queijo', 'Suco']],
            ['?onSale=true', ['Queijo']],
            ['?minPrice=6&maxPrice=10', ['Banana', 'Suco']],
            ['?maxPrice=5.49', ['Leite']],
            ['?category=acaiterias&available=true', ['Queijo']],
        ]
        for (const [query, expected] of cases) {
            assert.deepEqual(sortedNames(await listProducts(query)), expected, query)
        }
    })

    it('busca sem diferenciar acentos nem maiúsculas, exigindo todas as palavras', async () => {
        await createProduct({ name: 'Pão de Queijo Mineiro', description: 'Congelado, pacote de 1 kg' })
        await createProduct({ name: 'Queijo Minas Frescal', description: '' })
        await createProduct({ name: 'Pão Francês', description: '' })

        const cases: Array<[string, string[]]> = [
            ['pao', ['Pão Francês', 'Pão de Queijo Mineiro']],
            ['QUEIJO mineiro', ['Pão de Queijo Mineiro']],
            ['congelado', ['Pão de Queijo Mineiro']],
            ['francês', ['Pão Francês']],
            ['queijo', ['Pão de Queijo Mineiro', 'Queijo Minas Frescal']],
            ['chocolate', []],
        ]
        for (const [search, expected] of cases) {
            const page = await listProducts(`?search=${encodeURIComponent(search)}`)
            assert.deepEqual(sortedNames(page), expected, search)
        }
    })

    it('ordena por preço e por avaliação', async () => {
        const cheap = await createProduct({ name: 'Barato', price: 2 })
        const mid = await createProduct({ name: 'Médio', price: 10 })
        const pricey = await createProduct({ name: 'Caro', price: 50 })
        ctx.repos.products.set(cheap.id, { rating: 3.5, reviewCount: 4 })
        ctx.repos.products.set(mid.id, { rating: 4.8, reviewCount: 30 })
        ctx.repos.products.set(pricey.id, { rating: 4.8, reviewCount: 12 })

        const order = async (sort: string) =>
            (await listProducts(`?sort=${sort}`)).items.map((product) => product.name)
        assert.deepEqual(await order('price_asc'), ['Barato', 'Médio', 'Caro'])
        assert.deepEqual(await order('price_desc'), ['Caro', 'Médio', 'Barato'])
        // empate na nota: desempata pelo número de avaliações
        assert.deepEqual(await order('rating'), ['Médio', 'Caro', 'Barato'])
    })

    it('busca também pelo nome da categoria e acha o singular a partir do plural', async () => {
        const acaiteria = addStore('Tigela Roxa', 'acaiterias')
        const restaurante = addStore('Cantina', 'restaurantes')
        await createProduct({ name: 'Suco de Laranja', description: 'Garrafa de 1 litro', storeId: restaurante })
        await createProduct({ name: 'Barca 700 ml', description: '', storeId: acaiteria })
        await createProduct({ name: 'Banana Prata' })

        const cases: Array<[string, string[]]> = [
            ['restaurante', ['Suco de Laranja']],
            ['açaí', ['Barca 700 ml']],
            ['lanchonetes', ['Banana Prata']],
            ['lanche', ['Banana Prata']],
            ['bananas', ['Banana Prata']],
            ['sucos restaurantes', ['Suco de Laranja']],
            // a categoria vale por uma palavra; as outras continuam obrigatórias
            ['barca restaurantes', []],
        ]
        for (const [search, expected] of cases) {
            const page = await listProducts(`?search=${encodeURIComponent(search)}`)
            assert.deepEqual(sortedNames(page), expected, search)
        }
    })

    it('ordena de A a Z sem diferenciar acentos nem maiúsculas', async () => {
        await createProduct({ name: 'Uva Itália' })
        await createProduct({ name: 'água de Coco' })
        await createProduct({ name: 'Abacaxi Pérola' })

        const page = await listProducts('?sort=name')
        assert.deepEqual(
            page.items.map((product) => product.name),
            ['Abacaxi Pérola', 'água de Coco', 'Uva Itália'],
        )
    })

    const invalidQueries: Array<[string, string]> = [
        ['?category=eletronicos', 'category'],
        // as categorias de mercado saíram
        ['?category=frutas-vegetais', 'category'],
        ['?minPrice=abc', 'minPrice'],
        ['?minPrice=10.999', 'minPrice'],
        ['?minPrice=10&maxPrice=5', 'minPrice'],
        ['?organic=sim', 'organic'],
        ['?sort=aleatorio', 'sort'],
        ['?limit=101', 'limit'],
        ['?page=0', 'page'],
        ['?search=%21%21%21', 'search'],
        ['?category=lanchonetes&category=acaiterias', 'category'],
        ['?foo=1', 'foo'],
    ]

    for (const [query, field] of invalidQueries) {
        it(`rejeita o filtro inválido ${query}`, async () => {
            const error = expectError(await ctx.request('GET', `/api/products${query}`), 400, ErrorCode.VALIDATION_ERROR)
            assert.ok(error.details?.[field], `esperado erro em ${field}: ${JSON.stringify(error.details)}`)
        })
    }

    it('includeHidden mostra os ocultos só para ADMIN', async () => {
        await createProduct({ name: 'Visível' })
        await createProduct({ name: 'Oculto', isActive: false })

        expectError(await ctx.request('GET', '/api/products?includeHidden=true'), 401, ErrorCode.UNAUTHENTICATED)
        const { accessToken } = await ctx.loginAs(UserRole.CLIENTE)
        expectError(
            await ctx.request('GET', '/api/products?includeHidden=true', { token: accessToken }),
            403,
            ErrorCode.FORBIDDEN
        )

        assert.deepEqual(sortedNames(await listProducts('?includeHidden=true', adminToken)), ['Oculto', 'Visível'])
        // sem pedir, nem o ADMIN vê os ocultos: a vitrine é igual para todos
        assert.deepEqual(sortedNames(await listProducts('', adminToken)), ['Visível'])
    })

    it('com token inválido responde 401, para o front renovar a sessão', async () => {
        const res = await ctx.request('GET', '/api/products', { token: 'token-invalido' })
        expectError(res, 401, ErrorCode.TOKEN_INVALID)
    })
})

describe('GET /api/products/:id', () => {
    it('devolve um produto ativo para qualquer visitante', async () => {
        const created = await createProduct()
        const res = await ctx.request('GET', `/api/products/${created.id}`)
        assert.deepEqual(expectSuccess<{ product: ProductBody }>(res, 200).product, created)
    })

    it('produto oculto só aparece para ADMIN', async () => {
        const hidden = await createProduct({ isActive: false })

        expectError(await ctx.request('GET', `/api/products/${hidden.id}`), 404, ErrorCode.NOT_FOUND)
        const { accessToken } = await ctx.loginAs(UserRole.CLIENTE)
        expectError(
            await ctx.request('GET', `/api/products/${hidden.id}`, { token: accessToken }),
            404,
            ErrorCode.NOT_FOUND
        )

        const res = await ctx.request('GET', `/api/products/${hidden.id}`, { token: adminToken })
        assert.equal(expectSuccess<{ product: ProductBody }>(res, 200).product.isActive, false)
    })

    it('id inválido ou inexistente dá 404', async () => {
        expectError(await ctx.request('GET', '/api/products/nao-e-um-uuid'), 404, ErrorCode.NOT_FOUND)
        expectError(
            await ctx.request('GET', '/api/products/7b0a3f7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b'),
            404,
            ErrorCode.NOT_FOUND
        )
    })
})

describe('PATCH /api/products/:id', () => {
    const patch = (id: string, body: unknown, token = adminToken) =>
        ctx.request('PATCH', `/api/products/${id}`, { token, body })

    it('altera só os campos enviados', async () => {
        const created = await createProduct()
        const res = await patch(created.id, { isAvailable: false, price: 5.5 })
        const updated = expectSuccess<{ product: ProductBody }>(res, 200).product

        assert.equal(updated.isAvailable, false)
        assert.equal(updated.price, 5.5)
        assert.equal(updated.name, created.name)
        assert.equal(updated.image, created.image)
        assert.equal(updated.isOrganic, created.isOrganic)
    })

    it('confere o preço original contra o valor final, juntando o que veio com o salvo', async () => {
        const product = await createProduct({ price: 8, originalPrice: 10 })

        // subir o preço acima do original quebraria a promoção
        const error = expectError(await patch(product.id, { price: 12 }), 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(error.details?.originalPrice, ORIGINAL_PRICE_MESSAGE)

        // tirar da promoção e subir o preço na mesma requisição
        const res = await patch(product.id, { price: 12, originalPrice: null })
        const updated = expectSuccess<{ product: ProductBody }>(res, 200).product
        assert.equal(updated.price, 12)
        assert.equal(updated.originalPrice, null)
        assert.equal(updated.discount, 0)
    })

    it('apaga a descrição com texto vazio', async () => {
        const product = await createProduct()
        const updated = expectSuccess<{ product: ProductBody }>(await patch(product.id, { description: '' }), 200)
        assert.equal(updated.product.description, '')
    })

    it('renomear atualiza a busca', async () => {
        const product = await createProduct({ name: 'Maçã Gala', description: '' })
        await patch(product.id, { name: 'Pera Williams' })

        assert.deepEqual(sortedNames(await listProducts('?search=pera')), ['Pera Williams'])
        assert.deepEqual(sortedNames(await listProducts('?search=maca')), [])
    })

    it('ocultar tira o produto da loja sem apagar', async () => {
        const product = await createProduct()
        expectSuccess(await patch(product.id, { isActive: false }), 200)

        assert.equal((await listProducts()).total, 0)
        expectError(await ctx.request('GET', `/api/products/${product.id}`), 404, ErrorCode.NOT_FOUND)
        assert.equal(await ctx.repos.products.count(), 1)

        expectSuccess(await patch(product.id, { isActive: true }), 200)
        assert.equal((await listProducts()).total, 1)
    })

    it('rejeita corpo vazio, campo desconhecido e produto inexistente', async () => {
        const product = await createProduct()
        expectError(await patch(product.id, {}), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await patch(product.id, { reviewCount: 99 }), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await patch('7b0a3f7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b', { isAvailable: false }), 404, ErrorCode.NOT_FOUND)
    })

    it('exige login de ADMIN', async () => {
        const product = await createProduct()
        expectError(await ctx.request('PATCH', `/api/products/${product.id}`, { body: { isAvailable: false } }), 401, ErrorCode.UNAUTHENTICATED)

        const { accessToken } = await ctx.loginAs(UserRole.CLIENTE)
        expectError(await patch(product.id, { isAvailable: false }, accessToken), 403, ErrorCode.FORBIDDEN)
        assert.equal((await ctx.repos.products.findById(product.id))?.isAvailable, true)
    })
})

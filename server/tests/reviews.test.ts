import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { OrderStatus } from '../src/enums/OrderStatus.js'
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

interface ReviewBody {
    id: string
    author: string
    rating: number
    comment: string
    reply: { text: string; at: string } | null
    createdAt: string
}

interface ProductReviewsBody {
    items: ReviewBody[]
    total: number
    page: number
    limit: number
    summary: { average: number; count: number; stars: { rating: number; count: number }[] }
    store: { average: number; count: number }
}

interface OwnReviewBody {
    productId: string
    productName: string
    rating: number
    comment: string
    reply: { text: string } | null
    hidden: boolean
}

interface PanelReviewBody extends ReviewBody {
    product: { id: string; name: string; image: string }
    hidden: boolean
}

type Login = Session & { record: UserWithProfile }

let ctx: TestContext
let admin: Login
let ana: Login
let bruno: Login
// loja A: a principal; loja B: Burguer do Zé
let lojaB: Store
let lojistaA: Login
let lojistaB: Login
let banana: Product
let leite: Product
let burguer: Product

beforeEach(async () => {
    ctx = await startTestApp()
    lojaB = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé', minOrderCents: 0 })
    admin = await ctx.loginAs(UserRole.ADMIN)
    ana = await ctx.loginAs(UserRole.CLIENTE, { name: 'Ana Maria Souza' })
    bruno = await ctx.loginAs(UserRole.CLIENTE, { name: 'Bruno' })
    lojistaA = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
    lojistaB = await ctx.loginAs(UserRole.LOJISTA, { storeId: lojaB.id })
    banana = await seedProduct(PRIMARY_STORE_ID, 'Banana Prata')
    leite = await seedProduct(PRIMARY_STORE_ID, 'Leite Integral')
    burguer = await seedProduct(lojaB.id, 'X-Burguer')
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const seedProduct = (storeId: string, name: string) =>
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
        isActive: true,
        searchText: name.toLowerCase(),
    })

async function placeOrder(customer: Login, products: Product[]): Promise<string> {
    const address = await ctx.request('POST', '/api/addresses', {
        token: customer.accessToken,
        body: {
            label: 'Casa',
            address: 'Rua das Flores, 120, Centro',
            city: 'Mucuri',
            state: 'BA',
            zip: '45930-000',
            lat: -18.0878,
            lng: -39.5514,
        },
    })
    const addressId = expectSuccess<{ address: { id: string } }>(address, 201).address.id
    const order = await ctx.request('POST', '/api/orders', {
        token: customer.accessToken,
        body: {
            items: products.map((product) => ({ productId: product.id, quantity: 1 })),
            addressId,
            paymentMethod: 'CASH',
        },
    })
    return expectSuccess<{ order: { id: string } }>(order, 201).order.id
}

// pedido entregue, sem passar pelas etapas da loja e do entregador
async function receive(customer: Login, products: Product[]): Promise<string> {
    const orderId = await placeOrder(customer, products)
    const delivered = await ctx.repos.orders.changeStatus({
        orderId,
        from: [OrderStatus.PENDING],
        expectedPartnerId: null,
        to: OrderStatus.DELIVERED,
        paidAt: ctx.clock.now(),
        actorRole: UserRole.ADMIN,
        note: '',
        restoreStock: false,
    })
    assert.ok(delivered)
    return orderId
}

const sendReview = (customer: Login, product: Product, body: unknown): Promise<ApiResponse> =>
    ctx.request('PUT', `/api/products/${product.id}/review`, { token: customer.accessToken, body })

// recebe o produto e avalia
async function review(customer: Login, product: Product, rating: number, comment = ''): Promise<void> {
    await receive(customer, [product])
    expectSuccess(await sendReview(customer, product, { rating, comment }), 200)
}

const reviewsOf = async (product: Product, query = '', token?: string): Promise<ProductReviewsBody> =>
    expectSuccess(await ctx.request('GET', `/api/products/${product.id}/reviews${query}`, { token }), 200)

const panel = async (token: string, query = ''): Promise<{ items: PanelReviewBody[]; total: number }> =>
    expectSuccess(await ctx.request('GET', `/api/reviews${query}`, { token }), 200)

const sendReply = (token: string, id: string, reply: unknown): Promise<ApiResponse> =>
    ctx.request('PUT', `/api/reviews/${id}/reply`, { token, body: { reply } })

const setHidden = (token: string, id: string, hidden: unknown): Promise<ApiResponse> =>
    ctx.request('PATCH', `/api/reviews/${id}/visibility`, { token, body: { hidden } })

const ratingOf = async (product: Product): Promise<[number, number]> => {
    const { product: body } = expectSuccess<{ product: { rating: number; reviewCount: number } }>(
        await ctx.request('GET', `/api/products/${product.id}`),
        200
    )
    return [body.rating, body.reviewCount]
}

const firstReviewId = async (product: Product): Promise<string> => (await reviewsOf(product)).items[0].id

// ---- testes ----

describe('avaliar: PUT /api/products/:id/review', () => {
    it('quem recebeu avalia, e a avaliação aparece no produto sem o nome completo', async () => {
        await receive(ana, [banana])
        const saved = expectSuccess<{ review: OwnReviewBody }>(
            await sendReview(ana, banana, { rating: 5, comment: '  Chegou quentinho  ' }),
            200
        ).review
        assert.deepEqual([saved.productId, saved.rating, saved.comment], [banana.id, 5, 'Chegou quentinho'])

        const page = await reviewsOf(banana)
        assert.equal(page.total, 1)
        assert.equal(page.items[0].author, 'Ana S.')
        assert.equal(page.items[0].comment, 'Chegou quentinho')
        assert.equal(page.items[0].reply, null)
        assert.ok(!JSON.stringify(page).includes('Maria'))
        assert.ok(!JSON.stringify(page).includes(ana.record.id))
        assert.deepEqual(await ratingOf(banana), [5, 1])
    })

    it('só a nota basta, e quem tem um nome só aparece com ele', async () => {
        await review(bruno, banana, 4)
        const [item] = (await reviewsOf(banana)).items
        assert.deepEqual([item.author, item.rating, item.comment], ['Bruno', 4, ''])
    })

    it('recusa quem ainda não recebeu o produto', async () => {
        // nunca pediu
        expectError(await sendReview(ana, banana, { rating: 5 }), 400, ErrorCode.INVALID_OPERATION)
        // pediu, mas não chegou
        await placeOrder(ana, [banana])
        expectError(await sendReview(ana, banana, { rating: 5 }), 400, ErrorCode.INVALID_OPERATION)
        // recebeu outro produto
        await receive(ana, [leite])
        expectError(await sendReview(ana, banana, { rating: 5 }), 400, ErrorCode.INVALID_OPERATION)
        // outro cliente recebeu
        await receive(bruno, [banana])
        expectError(await sendReview(ana, banana, { rating: 5 }), 400, ErrorCode.INVALID_OPERATION)
        assert.equal((await reviewsOf(banana)).total, 0)
    })

    it('exige login de cliente', async () => {
        const path = `/api/products/${banana.id}/review`
        expectError(await ctx.request('PUT', path, { body: { rating: 5 } }), 401, ErrorCode.UNAUTHENTICATED)
        for (const { accessToken } of [admin, lojistaA]) {
            expectError(await ctx.request('PUT', path, { token: accessToken, body: { rating: 5 } }), 403, ErrorCode.FORBIDDEN)
        }
    })

    it('confere a nota e o comentário', async () => {
        await receive(ana, [banana])
        for (const rating of [0, 6, 4.5, '5', null, undefined]) {
            const error = expectError(await sendReview(ana, banana, { rating }), 400, ErrorCode.VALIDATION_ERROR)
            assert.ok(error.details?.rating, `a nota ${String(rating)} deveria ser recusada`)
        }
        const long = expectError(
            await sendReview(ana, banana, { rating: 5, comment: 'a'.repeat(501) }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.ok(long.details?.comment)
        const extra = expectError(
            await sendReview(ana, banana, { rating: 5, reply: 'Obrigado!' }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(extra.details?.reply, 'Campo não permitido.')
        expectError(
            await ctx.request('PUT', '/api/products/nao-e-uuid/review', { token: ana.accessToken, body: { rating: 5 } }),
            404,
            ErrorCode.NOT_FOUND
        )
    })

    it('mantém as quebras de linha do comentário', async () => {
        await review(ana, banana, 5, 'Muito bom!\r\nVeio rápido.\n\n\n\nRecomendo.\u0007')
        assert.equal((await reviewsOf(banana)).items[0].comment, 'Muito bom!\nVeio rápido.\n\nRecomendo.')
    })

    it('avaliar de novo troca a nota sem contar duas vezes, e a resposta da loja fica', async () => {
        await review(ana, banana, 1, 'Veio frio')
        expectSuccess(await sendReply(lojistaA.accessToken, await firstReviewId(banana), 'Vamos melhorar!'), 200)
        await review(ana, banana, 4, 'Agora veio certo')

        const page = await reviewsOf(banana)
        assert.equal(page.total, 1)
        assert.deepEqual([page.items[0].rating, page.items[0].comment], [4, 'Agora veio certo'])
        assert.equal(page.items[0].reply?.text, 'Vamos melhorar!')
        assert.deepEqual(await ratingOf(banana), [4, 1])
    })
})

describe('página do produto: GET /api/products/:id/reviews', () => {
    it('soma as notas do produto e dá a média da loja, sem misturar as lojas', async () => {
        await review(ana, banana, 5)
        await review(bruno, banana, 2)
        await review(ana, leite, 5)
        await review(ana, burguer, 1)

        const page = await reviewsOf(banana)
        assert.equal(page.summary.average, 3.5)
        assert.equal(page.summary.count, 2)
        assert.deepEqual(page.summary.stars, [
            { rating: 5, count: 1 },
            { rating: 4, count: 0 },
            { rating: 3, count: 0 },
            { rating: 2, count: 1 },
            { rating: 1, count: 0 },
        ])
        // banana (5 e 2) e leite (5)
        assert.deepEqual(page.store, { average: 4, count: 3 })
        assert.deepEqual((await reviewsOf(burguer)).store, { average: 1, count: 1 })
        assert.deepEqual(await ratingOf(banana), [3.5, 2])
    })

    it('sem avaliações, responde zerado', async () => {
        const page = await reviewsOf(banana)
        assert.deepEqual([page.items, page.total, page.summary.average, page.store.count], [[], 0, 0, 0])
    })

    it('mostra as mais recentes primeiro, em páginas', async () => {
        await review(ana, banana, 5, 'primeira')
        await review(bruno, banana, 4, 'segunda')
        const first = await reviewsOf(banana, '?limit=1')
        const second = await reviewsOf(banana, '?limit=1&page=2')
        assert.deepEqual([first.items[0].comment, second.items[0].comment], ['segunda', 'primeira'])
        assert.deepEqual([first.total, second.total, second.page, second.limit], [2, 2, 2, 1])
        // o resumo é do produto todo, não da página
        assert.equal(second.summary.count, 2)
        expectError(
            await ctx.request('GET', `/api/products/${banana.id}/reviews?limit=1000`),
            400,
            ErrorCode.VALIDATION_ERROR
        )
    })

    it('o produto oculto só mostra as avaliações para quem cuida da loja', async () => {
        await review(ana, banana, 5)
        await ctx.repos.products.update(banana.id, { isActive: false })
        const path = `/api/products/${banana.id}/reviews`
        expectError(await ctx.request('GET', path), 404, ErrorCode.NOT_FOUND)
        expectError(await ctx.request('GET', path, { token: lojistaB.accessToken }), 404, ErrorCode.NOT_FOUND)
        assert.equal((await reviewsOf(banana, '', lojistaA.accessToken)).total, 1)
        expectError(await ctx.request('GET', `/api/products/${randomUUID()}/reviews`), 404, ErrorCode.NOT_FOUND)
    })
})

describe('avaliações do cliente: GET /api/reviews/mine', () => {
    it('traz só as dele, para os produtos do pedido', async () => {
        const orderId = await receive(ana, [banana, leite])
        expectSuccess(await sendReview(ana, banana, { rating: 3, comment: 'Regular' }), 200)
        await review(bruno, leite, 5)

        const { reviews } = expectSuccess<{ reviews: OwnReviewBody[] }>(
            await ctx.request('GET', `/api/reviews/mine?orderId=${orderId}`, { token: ana.accessToken }),
            200
        )
        assert.equal(reviews.length, 1)
        assert.deepEqual(
            [reviews[0].productId, reviews[0].productName, reviews[0].rating, reviews[0].hidden],
            [banana.id, 'Banana Prata', 3, false]
        )
    })

    it('não abre o pedido de outro cliente', async () => {
        const orderId = await receive(ana, [banana])
        const path = `/api/reviews/mine?orderId=${orderId}`
        expectError(await ctx.request('GET', path, { token: bruno.accessToken }), 404, ErrorCode.NOT_FOUND)
        expectError(await ctx.request('GET', path, { token: lojistaA.accessToken }), 403, ErrorCode.FORBIDDEN)
        expectError(await ctx.request('GET', path), 401, ErrorCode.UNAUTHENTICATED)
        expectError(
            await ctx.request('GET', '/api/reviews/mine', { token: ana.accessToken }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
    })
})

describe('painel da loja: /api/reviews', () => {
    beforeEach(async () => {
        await review(ana, banana, 2, 'Veio verde')
        await review(bruno, leite, 5)
        await review(ana, burguer, 4, 'Bom lanche')
    })

    it('o lojista vê só as da loja dele; o admin escolhe a loja ou vê todas', async () => {
        const own = await panel(lojistaA.accessToken)
        assert.deepEqual(
            own.items.map((item) => item.product.name),
            ['Leite Integral', 'Banana Prata']
        )
        assert.equal((await panel(lojistaB.accessToken)).items[0].product.name, 'X-Burguer')
        expectError(
            await ctx.request('GET', `/api/reviews?storeId=${lojaB.id}`, { token: lojistaA.accessToken }),
            404,
            ErrorCode.NOT_FOUND
        )
        assert.equal((await panel(admin.accessToken)).total, 3)
        assert.equal((await panel(admin.accessToken, `?storeId=${lojaB.id}`)).total, 1)
        expectError(await ctx.request('GET', '/api/reviews', { token: ana.accessToken }), 403, ErrorCode.FORBIDDEN)
        expectError(await ctx.request('GET', '/api/reviews'), 401, ErrorCode.UNAUTHENTICATED)
    })

    it('a resposta da loja aparece no produto e pode ser corrigida', async () => {
        const id = await firstReviewId(banana)
        const { review: replied } = expectSuccess<{ review: PanelReviewBody }>(
            await sendReply(lojistaA.accessToken, id, 'Desculpe!\nFale com a gente.'),
            200
        )
        assert.equal(replied.reply?.text, 'Desculpe!\nFale com a gente.')
        assert.equal(replied.reply?.at, ctx.clock.now().toISOString())

        expectSuccess(await sendReply(lojistaA.accessToken, id, 'Desculpe pelo transtorno!'), 200)
        const [item] = (await reviewsOf(banana)).items
        assert.equal(item.reply?.text, 'Desculpe pelo transtorno!')
        // a nota do cliente não muda
        assert.deepEqual([item.rating, item.comment], [2, 'Veio verde'])
    })

    it('o lojista não responde pela outra loja', async () => {
        const id = await firstReviewId(burguer)
        expectError(await sendReply(lojistaA.accessToken, id, 'Obrigado!'), 404, ErrorCode.NOT_FOUND)
        expectError(await sendReply(ana.accessToken, id, 'Obrigado!'), 403, ErrorCode.FORBIDDEN)
        assert.equal((await reviewsOf(burguer)).items[0].reply, null)
    })

    it('confere a resposta', async () => {
        const id = await firstReviewId(banana)
        for (const reply of ['', '   ', 'a'.repeat(501), 10]) {
            expectError(await sendReply(lojistaA.accessToken, id, reply), 400, ErrorCode.VALIDATION_ERROR)
        }
        expectError(await sendReply(lojistaA.accessToken, randomUUID(), 'Obrigado!'), 404, ErrorCode.NOT_FOUND)
        expectError(await sendReply(lojistaA.accessToken, 'nao-e-uuid', 'Obrigado!'), 404, ErrorCode.NOT_FOUND)
    })

    it('separa as que esperam resposta', async () => {
        expectSuccess(await sendReply(lojistaA.accessToken, await firstReviewId(banana), 'Desculpe!'), 200)
        const waiting = await panel(lojistaA.accessToken, '?unanswered=true')
        assert.deepEqual(
            waiting.items.map((item) => item.product.name),
            ['Leite Integral']
        )
        // a ocultada não precisa de resposta
        expectSuccess(await setHidden(admin.accessToken, await firstReviewId(leite), true), 200)
        assert.equal((await panel(lojistaA.accessToken, '?unanswered=true')).total, 0)
    })
})

describe('ocultar: PATCH /api/reviews/:id/visibility', () => {
    it('só o admin oculta; a oculta sai do produto e das médias, e pode voltar', async () => {
        await review(ana, banana, 1, 'Comentário ofensivo')
        await review(bruno, banana, 5)
        const { id } = (await reviewsOf(banana)).items[1]
        for (const { accessToken } of [lojistaA, ana]) {
            expectError(await setHidden(accessToken, id, true), 403, ErrorCode.FORBIDDEN)
        }
        assert.deepEqual(await ratingOf(banana), [3, 2])

        expectSuccess(await setHidden(admin.accessToken, id, true), 200)
        const page = await reviewsOf(banana)
        assert.deepEqual([page.total, page.summary.average, page.store], [1, 5, { average: 5, count: 1 }])
        assert.deepEqual(await ratingOf(banana), [5, 1])
        // a loja continua vendo, marcada
        assert.deepEqual(
            (await panel(lojistaA.accessToken)).items.map((item) => item.hidden),
            [false, true]
        )
        // o cliente não traz a avaliação de volta avaliando de novo
        const again = expectSuccess<{ review: OwnReviewBody }>(await sendReview(ana, banana, { rating: 2 }), 200)
        assert.equal(again.review.hidden, true)
        assert.deepEqual(await ratingOf(banana), [5, 1])

        expectSuccess(await setHidden(admin.accessToken, id, false), 200)
        assert.deepEqual(await ratingOf(banana), [3.5, 2])
    })

    it('confere o corpo e a avaliação', async () => {
        await review(ana, banana, 1)
        expectError(await setHidden(admin.accessToken, await firstReviewId(banana), 'sim'), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await setHidden(admin.accessToken, randomUUID(), true), 404, ErrorCode.NOT_FOUND)
    })
})

describe('dados pessoais nas avaliações', () => {
    it('a cópia dos dados traz as avaliações do cliente', async () => {
        await review(ana, banana, 5, 'Ótima')
        await review(bruno, banana, 1, 'Do Bruno')
        const { reviews } = expectSuccess<{ reviews: OwnReviewBody[] }>(
            await ctx.request('GET', '/api/auth/my-data', { token: ana.accessToken }),
            200
        )
        assert.deepEqual(
            reviews.map((item) => [item.productName, item.rating, item.comment]),
            [['Banana Prata', 5, 'Ótima']]
        )
    })

    it('excluir a conta apaga o comentário e o nome, e a nota continua na média', async () => {
        await review(ana, banana, 3, 'Moro na Rua das Flores')
        await review(bruno, banana, 5, 'Do Bruno')
        expectSuccess(
            await ctx.request('POST', '/api/auth/delete-account', {
                token: ana.accessToken,
                body: { password: TEST_PASSWORD },
            }),
            200
        )
        const page = await reviewsOf(banana)
        assert.deepEqual(
            page.items.map((item) => [item.author, item.rating, item.comment]),
            [
                ['Bruno', 5, 'Do Bruno'],
                ['Conta excluída', 3, ''],
            ]
        )
        assert.equal(page.summary.average, 4)
    })
})

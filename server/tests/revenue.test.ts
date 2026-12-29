import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { OrderStatus } from '../src/enums/OrderStatus.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product, Store } from '../src/generated/prisma/client.js'
import { businessDay, monthRange, revenuePeriods } from '../src/utils/revenuePeriods.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import { expectError, expectSuccess, startTestApp, type Session, type TestContext } from './support/testApp.js'

interface RevenueBody {
    groupBy: string
    total: number
    platformFee: number
    orders: number
    periods: { start: string; end: string; total: number; platformFee: number; orders: number }[]
}

interface FeesBody {
    month: string
    total: number
    platformFee: number
    onlineFee: number
    orders: number
    stores: {
        id: string
        slug: string
        name: string
        total: number
        platformFee: number
        onlineFee: number
        orders: number
    }[]
}

describe('períodos do faturamento', () => {
    it('o dia é o de Brasília, não o de UTC', () => {
        assert.equal(businessDay(new Date('2026-12-12T02:59:59Z')), '2026-12-11')
        assert.equal(businessDay(new Date('2026-12-12T03:00:00Z')), '2026-12-12')
    })

    it('por dia: os últimos 30, terminando hoje', () => {
        const days = revenuePeriods('2026-12-12', 'day')
        assert.equal(days.length, 30)
        assert.deepEqual(days[0], { start: '2026-11-13', end: '2026-11-13' })
        assert.deepEqual(days[29], { start: '2026-12-12', end: '2026-12-12' })
    })

    it('por semana: de segunda a domingo, também na virada do ano', () => {
        const weeks = revenuePeriods('2027-01-01', 'week')
        assert.equal(weeks.length, 12)
        assert.deepEqual(weeks[11], { start: '2026-12-28', end: '2027-01-03' })
        assert.deepEqual(weeks[10], { start: '2026-12-21', end: '2026-12-27' })
        // o domingo ainda é da semana que começou na segunda; a segunda abre outra
        assert.equal(revenuePeriods('2026-12-13', 'week')[11].start, '2026-12-07')
        assert.equal(revenuePeriods('2026-12-14', 'week')[11].start, '2026-12-14')
    })

    it('por mês: do primeiro ao último dia, mesmo quando hoje é dia 31', () => {
        const months = revenuePeriods('2028-03-31', 'month')
        assert.equal(months.length, 12)
        assert.deepEqual(months[11], { start: '2028-03-01', end: '2028-03-31' })
        assert.deepEqual(months[10], { start: '2028-02-01', end: '2028-02-29' })
        assert.deepEqual(months[0], { start: '2027-04-01', end: '2027-04-30' })
    })

    it('um mês vai do primeiro ao último dia', () => {
        assert.deepEqual(monthRange('2026-12'), { start: '2026-12-01', end: '2026-12-31' })
        assert.deepEqual(monthRange('2028-02'), { start: '2028-02-01', end: '2028-02-29' })
    })
})

describe('faturamento no painel', () => {
    let ctx: TestContext
    let admin: Session
    let ana: Session
    let lojistaA: Session
    let lojaB: Store
    let lojistaB: Session
    let banana: Product
    let burguer: Product
    let addressId: string

    // o relógio dos testes marca 12/12/2026, sábado, 9h em Brasília
    beforeEach(async () => {
        ctx = await startTestApp()
        lojaB = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé', minOrderCents: 0, deliveryFeeCents: 300 })
        admin = await ctx.loginAs(UserRole.ADMIN)
        ana = await ctx.loginAs(UserRole.CLIENTE, { name: 'Ana' })
        lojistaA = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
        lojistaB = await ctx.loginAs(UserRole.LOJISTA, { storeId: lojaB.id })
        banana = await seedProduct(PRIMARY_STORE_ID, 'Banana Prata')
        burguer = await seedProduct(lojaB.id, 'X-Burguer')
        const address = await ctx.request('POST', '/api/addresses', {
            token: ana.accessToken,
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
        addressId = expectSuccess<{ address: { id: string } }>(address, 201).address.id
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
            unit: 'un',
            isAvailable: true,
            isOrganic: false,
            isActive: true,
            searchText: name.toLowerCase(),
        })

    const placeOrder = async (product: Product, quantity = 1, paymentMethod = 'CASH'): Promise<{ id: string; total: number }> => {
        const response = await ctx.request('POST', '/api/orders', {
            token: ana.accessToken,
            body: { items: [{ productId: product.id, quantity }], addressId, paymentMethod },
        })
        return expectSuccess<{ order: { id: string; total: number } }>(response, 201).order
    }

    // pedido entregue na hora indicada, sem passar pelas etapas; devolve a parte da
    // loja, que é o total pago sem a taxa de R$ 0,99
    const deliver = async (product: Product, at: string, quantity = 1): Promise<number> => {
        const { id, total } = await placeOrder(product, quantity)
        await finish(id, OrderStatus.DELIVERED)
        ctx.repos.orders.setDeliveredAt(id, new Date(at))
        return Math.round(total * 100 - 99) / 100
    }

    const finish = async (orderId: string, to: OrderStatus) => {
        const changed = await ctx.repos.orders.changeStatus({
            orderId,
            from: [OrderStatus.PENDING],
            expectedPartnerId: null,
            to,
            paidAt: to === OrderStatus.DELIVERED ? ctx.clock.now() : undefined,
            actorRole: UserRole.ADMIN,
            note: '',
        })
        assert.ok(changed)
    }

    const getRevenue = async (session: Session, query = ''): Promise<RevenueBody> =>
        expectSuccess<RevenueBody>(await ctx.request('GET', `/api/orders/revenue${query}`, { token: session.accessToken }), 200)

    const withSales = ({ periods }: RevenueBody) => periods.filter((period) => period.orders > 0)

    it('soma a parte da loja nos pedidos entregues, no dia da entrega em Brasília', async () => {
        // 23h30 do dia 10 em Brasília já é dia 11 em UTC
        const late = await deliver(burguer, '2026-12-11T02:30:00Z')
        const morning = await deliver(burguer, '2026-12-10T13:00:00Z', 2)
        const today = await deliver(burguer, '2026-12-12T11:00:00Z')
        // produto e entrega, sem a taxa da plataforma
        assert.equal(late, 28)

        const revenue = await getRevenue(lojistaB)
        assert.equal(revenue.groupBy, 'day')
        assert.equal(revenue.periods.length, 30)
        assert.deepEqual(withSales(revenue), [
            { start: '2026-12-10', end: '2026-12-10', total: late + morning, platformFee: 1.98, orders: 2 },
            { start: '2026-12-12', end: '2026-12-12', total: today, platformFee: 0.99, orders: 1 },
        ])
        assert.equal(revenue.total, late + morning + today)
        assert.equal(revenue.orders, 3)
    })

    it('agrupa por semana e por mês', async () => {
        const sunday = await deliver(burguer, '2026-12-06T15:00:00Z')
        const monday = await deliver(burguer, '2026-12-07T15:00:00Z')
        const saturday = await deliver(burguer, '2026-12-12T11:00:00Z')
        const november = await deliver(burguer, '2026-11-02T15:00:00Z')

        assert.deepEqual(withSales(await getRevenue(lojistaB, '?groupBy=week')), [
            { start: '2026-11-02', end: '2026-11-08', total: november, platformFee: 0.99, orders: 1 },
            { start: '2026-11-30', end: '2026-12-06', total: sunday, platformFee: 0.99, orders: 1 },
            { start: '2026-12-07', end: '2026-12-13', total: monday + saturday, platformFee: 1.98, orders: 2 },
        ])
        assert.deepEqual(withSales(await getRevenue(lojistaB, '?groupBy=month')), [
            { start: '2026-11-01', end: '2026-11-30', total: november, platformFee: 0.99, orders: 1 },
            { start: '2026-12-01', end: '2026-12-31', total: sunday + monday + saturday, platformFee: 2.97, orders: 3 },
        ])
    })

    it('não conta pedido em andamento, cancelado, antigo demais nem de outra loja', async () => {
        await placeOrder(burguer)
        await finish((await placeOrder(burguer)).id, OrderStatus.CANCELLED)
        await deliver(burguer, '2026-11-12T15:00:00Z')
        await deliver(banana, '2026-12-12T11:00:00Z')

        const revenue = await getRevenue(lojistaB)
        assert.equal(revenue.total, 0)
        assert.equal(revenue.orders, 0)
        assert.equal(withSales(revenue).length, 0)
    })

    it('o admin vê a loja que pedir ou a soma de todas', async () => {
        const a = await deliver(banana, '2026-12-12T11:00:00Z')
        const b = await deliver(burguer, '2026-12-12T11:00:00Z')
        assert.equal((await getRevenue(admin, `?storeId=${lojaB.id}`)).total, b)
        // a API soma centavos; em reais, 28 + 29,99 daria 57,989999...
        assert.equal((await getRevenue(admin)).total, Math.round((a + b) * 100) / 100)
        assert.equal((await getRevenue(lojistaA)).total, a)
    })

    it('só a loja vê o próprio faturamento', async () => {
        const partner = await ctx.loginAs(UserRole.ENTREGADOR)
        const get = (token?: string, query = '') => ctx.request('GET', `/api/orders/revenue${query}`, { token })
        expectError(await get(), 401, ErrorCode.UNAUTHENTICATED)
        expectError(await get(ana.accessToken), 403, ErrorCode.FORBIDDEN)
        expectError(await get(partner.accessToken), 403, ErrorCode.FORBIDDEN)
        expectError(await get(lojistaA.accessToken, `?storeId=${lojaB.id}`), 404, ErrorCode.NOT_FOUND)
        expectError(await get(lojistaB.accessToken, '?groupBy=year'), 400, ErrorCode.VALIDATION_ERROR)
    })

    describe('taxa da plataforma', () => {
        const getFees = async (month: string): Promise<FeesBody> =>
            expectSuccess<FeesBody>(
                await ctx.request('GET', `/api/orders/fees?month=${month}`, { token: admin.accessToken }),
                200
            )
        const feeSeenBy = async (session: Session, orderId: string) =>
            expectSuccess<{ order: { platformFee: number } }>(
                await ctx.request('GET', `/api/orders/${orderId}`, { token: session.accessToken }),
                200
            ).order.platformFee

        it('soma R$ 0,99 ao total que o cliente paga', async () => {
            const { id, total } = await placeOrder(burguer, 2)
            // 2 x R$ 25, R$ 3 de entrega e a taxa
            assert.equal(total, 53.99)
            assert.equal((await ctx.repos.orders.findById(id))?.platformFeeCents, 99)
        })

        it('aparece no pedido para o cliente, a loja e o admin', async () => {
            const { id } = await placeOrder(burguer)
            for (const session of [ana, lojistaB, admin]) assert.equal(await feeSeenBy(session, id), 0.99)
        })

        it('pedido cancelado não entra no resumo', async () => {
            const { id } = await placeOrder(burguer)
            await finish(id, OrderStatus.CANCELLED)
            assert.deepEqual(await getFees('2026-12'), { month: '2026-12', total: 0, platformFee: 0, onlineFee: 0, orders: 0, stores: [] })
        })

        it('soma por loja os entregues no mês, na virada de Brasília', async () => {
            const a = await deliver(banana, '2026-12-05T15:00:00Z')
            const b1 = await deliver(burguer, '2026-12-01T03:00:00Z')
            const b2 = await deliver(burguer, '2027-01-01T02:59:59Z')
            // 23h59 de 30/11 e meia-noite de 01/01 em Brasília são de outros meses
            const november = await deliver(burguer, '2026-12-01T02:59:59Z')
            await deliver(burguer, '2027-01-01T03:00:00Z')
            await placeOrder(burguer)

            const lojaA = await ctx.repos.store.findById(PRIMARY_STORE_ID)
            const december = await getFees('2026-12')
            assert.deepEqual(december.stores, [
                { id: lojaB.id, slug: lojaB.slug, name: lojaB.name, total: b1 + b2, platformFee: 1.98, onlineFee: 0, orders: 2 },
                { id: PRIMARY_STORE_ID, slug: lojaA?.slug, name: lojaA?.name, total: a, platformFee: 0.99, onlineFee: 0, orders: 1 },
            ])
            assert.equal(december.platformFee, 2.97)
            assert.equal(december.orders, 3)
            assert.equal((await getFees('2026-11')).total, november)
        })

        it('separa a taxa que já veio no pagamento online da que a loja ainda deve', async () => {
            await ctx.connectSeller(lojaB.id)
            await deliver(burguer, '2026-12-05T15:00:00Z')
            for (let count = 0; count < 2; count++) {
                const { id } = await placeOrder(burguer, 1, 'PIX')
                ctx.gateway.pay(ctx.gateway.lastPaymentId())
                ctx.clock.advance(6_000)
                await ctx.request('GET', `/api/orders/${id}`, { token: ana.accessToken })
                await finish(id, OrderStatus.DELIVERED)
                ctx.repos.orders.setDeliveredAt(id, new Date('2026-12-06T15:00:00Z'))
            }

            const { platformFee, onlineFee, stores } = await getFees('2026-12')
            assert.deepEqual([platformFee, onlineFee], [2.97, 1.98])
            assert.deepEqual([stores[0]?.platformFee, stores[0]?.onlineFee], [2.97, 1.98])
        })

        it('o resumo por loja é só do admin', async () => {
            const get = (token?: string, query = '?month=2026-12') => ctx.request('GET', `/api/orders/fees${query}`, { token })
            expectError(await get(), 401, ErrorCode.UNAUTHENTICATED)
            expectError(await get(lojistaB.accessToken), 403, ErrorCode.FORBIDDEN)
            expectError(await get(ana.accessToken), 403, ErrorCode.FORBIDDEN)
            for (const query of ['', '?month=2026-13', '?month=12/2026']) {
                expectError(await get(admin.accessToken, query), 400, ErrorCode.VALIDATION_ERROR)
            }
        })
    })
})

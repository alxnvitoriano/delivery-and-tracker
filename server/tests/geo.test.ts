import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product } from '../src/generated/prisma/client.js'
import { expectError, expectSuccess, startTestApp, type Session, type TestContext } from './support/testApp.js'
import { DELIVERY_AREA } from '../src/utils/deliveryArea.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'

type Login = Session & { record: { id: string } }

interface StoreBody {
    address: string
    city: string
    state: string
    zip: string
    lat: number
    lng: number
}

interface RouteBody {
    from: 'store' | 'partner'
    distanceMeters: number
    durationSeconds: number
    path: [number, number][]
}

// a loja no centro de Mucuri e a casa do cliente no bairro
const LOJA = { address: 'Avenida Central, 536, Centro', city: 'Mucuri', state: 'ba', zip: '45930-000', lat: -18.0865, lng: -39.5513 }
const CASA = { lat: -18.0801, lng: -39.5602 }

let ctx: TestContext
let adminToken: string
let customer: Login
let partner: Login
let addressId: string
let banana: Product

beforeEach(async () => {
    ctx = await startTestApp()
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
    customer = await ctx.loginAs(UserRole.CLIENTE)
    partner = await ctx.loginAs(UserRole.ENTREGADOR)
    await ctx.repos.users.setAvailability(partner.record.id, true)
    const res = await ctx.request('POST', '/api/addresses', {
        token: customer.accessToken,
        body: { label: 'Casa', address: 'Rua Severino Vieira, 45, Centro', city: 'Mucuri', state: 'BA', zip: '45930-000', ...CASA },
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

const saveStore = async (body: Record<string, unknown> = LOJA) =>
    expectSuccess<{ store: StoreBody }>(await ctx.request('PUT', '/api/store', { token: adminToken, body }), 200).store

const post = (path: string, token: string, body?: unknown) => ctx.request('POST', path, { token, body })

const placeOrder = async (): Promise<string> => {
    const res = await post('/api/orders', customer.accessToken, {
        items: [{ productId: banana.id, quantity: 1 }],
        addressId,
        paymentMethod: 'CASH',
    })
    return expectSuccess<{ order: { id: string } }>(res, 201).order.id
}

const sendOut = async (id: string): Promise<void> => {
    expectSuccess(await post(`/api/orders/${id}/confirm`, adminToken), 200)
    expectSuccess(await post(`/api/orders/${id}/assign`, adminToken, { partnerId: partner.record.id }), 200)
    expectSuccess(await post(`/api/orders/${id}/pack`, partner.accessToken), 200)
    expectSuccess(await post(`/api/orders/${id}/dispatch`, partner.accessToken), 200)
}

const routeOf = async (id: string, token = customer.accessToken): Promise<RouteBody | null> =>
    expectSuccess<{ route: RouteBody | null }>(await ctx.request('GET', `/api/orders/${id}/route`, { token }), 200).route

// ---- loja ----

describe('endereço da loja', () => {
    it('começa vazio, o ADMIN cadastra e qualquer um consulta', async () => {
        const before = await ctx.request('GET', '/api/store')
        assert.equal(expectSuccess<{ store: StoreBody | null }>(before, 200).store, null)

        const saved = await saveStore()
        assert.deepEqual(saved, { ...LOJA, state: 'BA', zip: '45930000' })

        const after = await ctx.request('GET', '/api/store')
        assert.deepEqual(expectSuccess<{ store: StoreBody }>(after, 200).store, saved)

        // salvar de novo troca o endereço da loja principal
        const moved = await saveStore({ ...LOJA, lat: -18.09, lng: -39.55 })
        assert.equal(moved.lat, -18.09)
        assert.equal((await ctx.repos.store.findById(PRIMARY_STORE_ID))?.lat, -18.09)
    })

    it('só o ADMIN muda, e com o ponto no mapa', async () => {
        expectError(await ctx.request('PUT', '/api/store', { body: LOJA }), 401, ErrorCode.UNAUTHENTICATED)
        for (const token of [customer.accessToken, partner.accessToken]) {
            expectError(await ctx.request('PUT', '/api/store', { token, body: LOJA }), 403, ErrorCode.FORBIDDEN)
        }

        const { lat: _lat, ...semPonto } = LOJA
        const res = await ctx.request('PUT', '/api/store', { token: adminToken, body: { ...semPonto, state: 'XX' } })
        const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(error.details?.lat, 'Campo obrigatório.')
        assert.equal(error.details?.state, 'Estado inválido.')
        assert.equal((await ctx.repos.store.findById(PRIMARY_STORE_ID))?.address, null)
    })
})

// ---- CEP e busca ----

describe('GET /api/geo/cep/:zip', () => {
    beforeEach(() => {
        ctx.geo.ceps.set('45930000', { zip: '45930000', street: '', district: '', city: 'Mucuri', state: 'BA' })
    })

    it('devolve cidade e estado do CEP, e guarda a resposta', async () => {
        for (const zip of ['45930-000', '45930000']) {
            const res = await ctx.request('GET', `/api/geo/cep/${zip}`, { token: customer.accessToken })
            assert.deepEqual(expectSuccess<{ address: unknown }>(res, 200).address, {
                zip: '45930000',
                street: '',
                district: '',
                city: 'Mucuri',
                state: 'BA',
            })
        }
        assert.deepEqual(ctx.geo.cepCalls, ['45930000'])
    })

    it('CEP inexistente, CEP inválido e sem login', async () => {
        const missing = await ctx.request('GET', '/api/geo/cep/99999999', { token: customer.accessToken })
        assert.match(expectError(missing, 404, ErrorCode.NOT_FOUND).message, /CEP não encontrado/)

        const invalid = await ctx.request('GET', '/api/geo/cep/1234', { token: customer.accessToken })
        assert.equal(expectError(invalid, 400, ErrorCode.VALIDATION_ERROR).details?.zip, 'O CEP tem 8 dígitos.')

        expectError(await ctx.request('GET', '/api/geo/cep/45930000'), 401, ErrorCode.UNAUTHENTICATED)
    })

    it('serviço fora do ar vira 503, e a próxima tentativa funciona', async () => {
        ctx.geo.failNext = true
        const down = await ctx.request('GET', '/api/geo/cep/45930000', { token: customer.accessToken })
        assert.match(expectError(down, 503, ErrorCode.GEO_UNAVAILABLE).message, /CEP/)

        expectSuccess(await ctx.request('GET', '/api/geo/cep/45930000', { token: customer.accessToken }), 200)
    })
})

describe('GET /api/geo/search', () => {
    const SUGESTAO = {
        label: 'Rua Severino Vieira, Centro, Mucuri - BA',
        street: 'Rua Severino Vieira',
        number: '',
        district: 'Centro',
        city: 'Mucuri',
        state: 'BA',
        zip: '',
        lat: -18.0801,
        lng: -39.5602,
    }

    it('busca perto da loja; sem o endereço dela, perto do centro de Mucuri', async () => {
        ctx.geo.suggestions = [SUGESTAO]
        const search = (q: string) =>
            ctx.request('GET', `/api/geo/search?q=${encodeURIComponent(q)}`, { token: customer.accessToken })

        const before = expectSuccess<{ suggestions: unknown[] }>(await search('Rua Severino'), 200)
        assert.deepEqual(before.suggestions, [SUGESTAO])
        assert.deepEqual(ctx.geo.searchCalls[0]?.near, { ...DELIVERY_AREA.center })

        await saveStore({ ...LOJA, lat: -18.0912, lng: -39.5571 })
        await search('  rua   Severino  ')
        assert.deepEqual(ctx.geo.searchCalls[1], { query: 'rua Severino', near: { lat: -18.0912, lng: -39.5571 } })

        // a mesma busca (sem diferenciar maiúsculas) sai do cache
        await search('RUA SEVERINO')
        assert.equal(ctx.geo.searchCalls.length, 2)
    })

    it('pede pelo menos 3 letras e exige login', async () => {
        const res = await ctx.request('GET', '/api/geo/search?q=ab', { token: customer.accessToken })
        assert.match(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.q ?? '', /3 letras/)
        expectError(await ctx.request('GET', '/api/geo/search?q=Rua'), 401, ErrorCode.UNAUTHENTICATED)
        assert.equal(ctx.geo.searchCalls.length, 0)
    })
})

// ---- rota do pedido ----

describe('GET /api/orders/:id/route', () => {
    it('antes da saída, a rota vai da loja até a casa', async () => {
        await saveStore()
        const id = await placeOrder()

        const route = await routeOf(id)
        assert.equal(route?.from, 'store')
        assert.equal(route?.distanceMeters, 1500)
        assert.deepEqual(ctx.geo.routeCalls[ctx.geo.routeCalls.length - 1], { from: { lat: LOJA.lat, lng: LOJA.lng }, to: CASA })

        // admin vê a mesma rota (já guardada)
        assert.equal((await routeOf(id, adminToken))?.from, 'store')
        assert.equal(ctx.geo.routeCalls.length, 1)
    })

    it('depois que o entregador sai, a rota parte da posição dele', async () => {
        await saveStore()
        const id = await placeOrder()
        await sendOut(id)

        // saiu, mas a posição ainda não chegou: continua da loja
        assert.equal((await routeOf(id))?.from, 'store')

        const position = { lat: -18.0841, lng: -39.555 }
        await ctx.request('PUT', '/api/orders/deliveries/location', { token: partner.accessToken, body: position })
        for (const token of [customer.accessToken, partner.accessToken]) {
            const route = await routeOf(id, token)
            assert.equal(route?.from, 'partner')
            assert.deepEqual(route?.path, [
                [position.lat, position.lng],
                [CASA.lat, CASA.lng],
            ])
        }
        assert.deepEqual(ctx.geo.routeCalls[ctx.geo.routeCalls.length - 1], { from: position, to: CASA })
    })

    it('sem endereço da loja, sem caminho ou pedido encerrado: sem rota', async () => {
        const id = await placeOrder()
        assert.equal(await routeOf(id), null)
        assert.equal(ctx.geo.routeCalls.length, 0)

        await saveStore()
        ctx.geo.nextRoute = null
        assert.equal(await routeOf(id), null)

        ctx.geo.nextRoute = undefined
        expectSuccess(await post(`/api/orders/${id}/cancel`, customer.accessToken, { reason: 'Desisti' }), 200)
        assert.equal(await routeOf(id), null)
    })

    it('só quem vê o pedido vê a rota', async () => {
        await saveStore()
        const id = await placeOrder()
        const other = await ctx.loginAs(UserRole.CLIENTE)
        expectError(await ctx.request('GET', `/api/orders/${id}/route`, { token: other.accessToken }), 404, ErrorCode.NOT_FOUND)
        // entregador que não pegou o pedido
        expectError(
            await ctx.request('GET', `/api/orders/${id}/route`, { token: partner.accessToken }),
            404,
            ErrorCode.NOT_FOUND
        )
    })

    it('serviço de rotas fora do ar vira 503', async () => {
        await saveStore()
        const id = await placeOrder()
        ctx.geo.failNext = true
        const res = await ctx.request('GET', `/api/orders/${id}/route`, { token: customer.accessToken })
        assert.match(expectError(res, 503, ErrorCode.GEO_UNAVAILABLE).message, /rota/)
    })
})

describe('pedido com endereço sem ponto no mapa', () => {
    it('é recusado até o cliente confirmar o ponto', async () => {
        const antigo = await ctx.repos.addresses.create(
            customer.record.id,
            { label: 'Antigo', address: 'Rua Velha, 10', city: 'Mucuri', state: 'BA', zip: '45930000', lat: null, lng: null },
            { isDefault: false, limit: 10 }
        )
        assert.ok(antigo)
        const res = await post('/api/orders', customer.accessToken, {
            items: [{ productId: banana.id, quantity: 1 }],
            addressId: antigo.id,
            paymentMethod: 'CASH',
        })
        assert.match(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.addressId ?? '', /ponto deste endereço/)
    })
    it('endereço salvo antes do limite da área de entrega também é recusado', async () => {
        const longe = await ctx.repos.addresses.create(
            customer.record.id,
            { label: 'Longe', address: 'Rua Velha, 10', city: 'Teófilo Otoni', state: 'MG', zip: '39800000', lat: -17.8575, lng: -41.5053 },
            { isDefault: false, limit: 10 }
        )
        assert.ok(longe)
        const res = await post('/api/orders', customer.accessToken, {
            items: [{ productId: banana.id, quantity: 1 }],
            addressId: longe.id,
            paymentMethod: 'CASH',
        })
        assert.match(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details?.addressId ?? '', /só na cidade de Mucuri/)
    })
})

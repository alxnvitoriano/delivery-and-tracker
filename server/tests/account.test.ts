import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product } from '../src/generated/prisma/client.js'
import { ERASED_ADDRESS, ERASED_NAME } from '../src/repositories/AccountRepository.js'
import { TERMS_VERSION } from '../src/services/UserService.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import {
    TEST_PASSWORD,
    expectError,
    expectSuccess,
    startTestApp,
    type Session,
    type SessionBody,
    type TestContext,
} from './support/testApp.js'

interface OrderBody {
    id: string
    status: string
    customer?: { name: string; email?: string; phone: string }
    shippingAddress: { label: string; address: string; city: string; zip: string; lat: number | null }
}

interface DataExport {
    account: { id: string; email: string; termsVersion: string | null }
    addresses: { id: string }[]
    orders: { id: string }[]
}

let ctx: TestContext
let adminToken: string
let customer: Session
let addressId: string
let banana: Product

beforeEach(async () => {
    ctx = await startTestApp()
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
    // cadastro público: aceita os termos
    const res = await ctx.request('POST', '/api/auth/register', {
        body: { name: 'Ana Cliente', email: 'ana@teste.com', password: TEST_PASSWORD, phone: '(73) 98888-0000', acceptTerms: true },
    })
    const data = expectSuccess<SessionBody>(res, 201)
    assert.ok(res.refreshCookie)
    customer = { ...data, refreshToken: res.refreshCookie }
    const address = await ctx.request('POST', '/api/addresses', {
        token: customer.accessToken,
        body: { label: 'Casa', address: 'Rua das Flores, 120', city: 'Mucuri', state: 'BA', zip: '45930-000', lat: -18.08, lng: -39.55 },
    })
    addressId = expectSuccess<{ address: { id: string } }>(address, 201).address.id
    banana = await ctx.repos.products.create({
        storeId: PRIMARY_STORE_ID,
        name: 'Banana Prata',
        description: '',
        priceCents: 690,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/banana.jpg',
        category: 'frutas-vegetais',
        unit: 'kg',
        stock: 10,
        isOrganic: false,
        isActive: true,
        searchText: 'banana prata',
    })
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const placeOrder = async (): Promise<OrderBody> =>
    expectSuccess<{ order: OrderBody }>(
        await ctx.request('POST', '/api/orders', {
            token: customer.accessToken,
            body: { items: [{ productId: banana.id, quantity: 1 }], addressId, paymentMethod: 'CASH' },
        }),
        201
    ).order

const cancelAsCustomer = async (id: string) =>
    expectSuccess(await ctx.request('POST', `/api/orders/${id}/cancel`, { token: customer.accessToken, body: {} }), 200)

const deleteAccount = (password: string, token = customer.accessToken) =>
    ctx.request('POST', '/api/auth/delete-account', { token, body: { password } })

// ---- testes ----

describe('cópia dos dados: GET /api/auth/my-data', () => {
    it('traz a conta com o aceite dos termos, os endereços e os pedidos', async () => {
        const first = await placeOrder()
        const second = await placeOrder()

        const data = expectSuccess<DataExport>(
            await ctx.request('GET', '/api/auth/my-data', { token: customer.accessToken }),
            200
        )
        assert.equal(data.account.email, 'ana@teste.com')
        assert.equal(data.account.termsVersion, TERMS_VERSION)
        assert.deepEqual(
            data.addresses.map((address) => address.id),
            [addressId]
        )
        assert.deepEqual(data.orders.map((order) => order.id).sort(), [first.id, second.id].sort())
        assert.ok(!JSON.stringify(data).includes('password'))
    })

    it('exige login', async () => {
        expectError(await ctx.request('GET', '/api/auth/my-data'), 401, ErrorCode.UNAUTHENTICATED)
    })
})

describe('excluir a conta: POST /api/auth/delete-account', () => {
    it('apaga os dados pessoais, encerra as sessões e deixa o pedido anônimo para a loja', async () => {
        const order = await placeOrder()
        await cancelAsCustomer(order.id)

        const res = await deleteAccount(TEST_PASSWORD)
        expectSuccess(res, 200)
        assert.ok(res.cookieCleared, 'o cookie da sessão deveria ser apagado')

        // ninguém entra mais: nem com a senha, nem com a sessão antiga
        expectError(
            await ctx.request('POST', '/api/auth/login', { body: { email: 'ana@teste.com', password: TEST_PASSWORD } }),
            401,
            ErrorCode.INVALID_CREDENTIALS
        )
        // o access token antigo cai como o de uma conta desativada
        expectError(
            await ctx.request('GET', '/api/auth/me', { token: customer.accessToken }),
            403,
            ErrorCode.USER_INACTIVE
        )
        assert.equal(
            (await ctx.request('POST', '/api/auth/refresh', { refreshToken: customer.refreshToken })).status,
            401
        )

        const stored = await ctx.repos.users.findById(customer.user.id)
        assert.equal(stored?.name, ERASED_NAME)
        assert.equal(stored?.phone, '')
        assert.equal(stored?.isActive, false)
        assert.ok(stored?.deletedAt)
        assert.ok(!stored?.email.includes('ana'))
        assert.deepEqual(await ctx.repos.addresses.listByUser(customer.user.id), [])

        // a loja ainda vê o pedido, sem o endereço nem o contato
        const seen = expectSuccess<{ order: OrderBody }>(
            await ctx.request('GET', `/api/orders/${order.id}`, { token: adminToken }),
            200
        ).order
        assert.equal(seen.status, 'CANCELLED')
        assert.equal(seen.customer?.name, ERASED_NAME)
        assert.equal(seen.customer?.phone, '')
        assert.equal(seen.shippingAddress.address, ERASED_ADDRESS)
        assert.equal(seen.shippingAddress.zip, '')
        assert.equal(seen.shippingAddress.lat, null)
        assert.equal(seen.shippingAddress.city, 'Mucuri')

        // o e-mail fica livre para uma conta nova
        expectSuccess(
            await ctx.request('POST', '/api/auth/register', {
                body: { name: 'Ana de Novo', email: 'ana@teste.com', password: TEST_PASSWORD, acceptTerms: true },
            }),
            201
        )
    })

    it('a plataforma não reativa uma conta excluída', async () => {
        expectSuccess(await deleteAccount(TEST_PASSWORD), 200)
        const error = expectError(
            await ctx.request('PATCH', `/api/users/${customer.user.id}/status`, {
                token: adminToken,
                body: { isActive: true },
            }),
            400,
            ErrorCode.INVALID_OPERATION
        )
        assert.match(error.message, /excluída/)
    })

    it('senha errada não exclui nada', async () => {
        const error = expectError(await deleteAccount('Errada123'), 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(error.details?.password, 'Senha incorreta.')
        assert.equal((await ctx.repos.users.findById(customer.user.id))?.name, 'Ana Cliente')
        assert.equal((await ctx.repos.addresses.listByUser(customer.user.id)).length, 1)
    })

    it('com pedido em andamento, pede para esperar a entrega', async () => {
        await placeOrder()
        expectError(await deleteAccount(TEST_PASSWORD), 409, ErrorCode.ACTIVE_ORDERS)
        assert.equal((await ctx.repos.users.findById(customer.user.id))?.isActive, true)
    })

    it('contas de loja e de entregador são excluídas pela plataforma', async () => {
        for (const role of [UserRole.LOJISTA, UserRole.ENTREGADOR, UserRole.ADMIN]) {
            const staff = await ctx.loginAs(role)
            expectError(await deleteAccount(TEST_PASSWORD, staff.accessToken), 403, ErrorCode.FORBIDDEN)
            assert.equal((await ctx.repos.users.findById(staff.record.id))?.isActive, true)
        }
    })

    it('exige login', async () => {
        expectError(
            await ctx.request('POST', '/api/auth/delete-account', { body: { password: TEST_PASSWORD } }),
            401,
            ErrorCode.UNAUTHENTICATED
        )
    })
})

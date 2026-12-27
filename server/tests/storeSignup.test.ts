import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { PartnerStatus } from '../src/enums/PartnerStatus.js'
import { StoreStatus } from '../src/enums/StoreStatus.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import { TERMS_VERSION } from '../src/services/UserService.js'
import type { Store } from '../src/generated/prisma/client.js'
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

// Etapa 3: a loja se inscreve sozinha (loja + login do dono, numa operação só)
// e a plataforma decide se ela vai para a vitrine. Recusar e suspender levam
// motivo; aprovar e reativar exigem o endereço no mapa. Cada decisão avisa os
// lojistas por e-mail, e a inscrição avisa os ADMINs.

interface PanelStoreBody {
    id: string
    slug: string
    name: string
    category: string
    phone: string
    status: StoreStatus
    statusReason: string
    statusChangedAt: string | null
    isOpen: boolean
    location: unknown
    checklist?: { activeProducts: number; deliveryPartners: number }
}

interface SessionBody {
    user: { id: string; role: UserRole; storeManager: { storeId: string } | null }
    accessToken: string
}

let ctx: TestContext
let admin: Session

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
    admin = await ctx.loginAs(UserRole.ADMIN, { email: 'admin@teste.com', name: 'Ana Admin' })
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const signupBody = (extra: Record<string, unknown> = {}) => ({
    storeName: 'Pastelaria da Rua',
    storeCategory: 'restaurantes',
    storePhone: '(73) 3333-4444',
    name: 'Carla Dona',
    email: 'carla@pastelaria.com',
    password: TEST_PASSWORD,
    phone: '(73) 98888-1111',
    acceptTerms: true,
    ...extra,
})

const signup = (body: Record<string, unknown> = signupBody()) =>
    ctx.request('POST', '/api/auth/register-store', { body })

async function signedUpStore(extra: Record<string, unknown> = {}): Promise<{ store: Store; owner: SessionBody }> {
    const owner = expectSuccess<SessionBody>(await signup(signupBody(extra)), 201)
    const storeId = owner.user.storeManager?.storeId
    assert.ok(storeId, 'o dono deveria sair ligado à loja nova')
    const store = ctx.repos.store.snapshot(storeId)
    assert.ok(store)
    return { store, owner }
}

const call = (method: string, path: string, token: string | undefined, body?: unknown): Promise<ApiResponse> =>
    ctx.request(method, path, { token, body })

const decide = (storeId: string, body: Record<string, unknown>, token = admin.accessToken) =>
    call('PATCH', `/api/stores/${storeId}/status`, token, body)

const decided = async (storeId: string, body: Record<string, unknown>): Promise<PanelStoreBody> =>
    expectSuccess<{ store: PanelStoreBody }>(await decide(storeId, body), 200).store

const invalidOperation = (res: ApiResponse) => expectError(res, 400, ErrorCode.INVALID_OPERATION)

const withLocation = (storeId: string) => ctx.repos.store.set(storeId, LOCATION)

const seedProduct = (storeId: string, name: string, isActive = true) =>
    ctx.repos.products.create({
        storeId,
        name,
        description: '',
        priceCents: 1200,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/pastel.jpg',
        unit: 'un',
        isAvailable: true,
        isOrganic: false,
        isActive,
        searchText: name.toLowerCase(),
    })

const showcaseNames = async (): Promise<string[]> =>
    expectSuccess<{ items: { name: string }[] }>(await ctx.request('GET', '/api/products'), 200).items.map(
        (product) => product.name
    )

// ---- testes ----

describe('inscrição de loja', () => {
    it('cria a loja fechada e aguardando aprovação, e o dono já entra logado como lojista dela', async () => {
        const res = await signup()
        const session = expectSuccess<SessionBody>(res, 201)
        assert.ok(res.refreshCookie, 'a inscrição deveria abrir a sessão (cookie do refresh token)')
        assert.equal(session.user.role, UserRole.LOJISTA)

        const storeId = session.user.storeManager?.storeId
        assert.ok(storeId)
        const store = expectSuccess<{ store: PanelStoreBody }>(
            await call('GET', `/api/stores/${storeId}`, session.accessToken),
            200
        ).store
        assert.equal(store.name, 'Pastelaria da Rua')
        assert.equal(store.slug, 'pastelaria-da-rua')
        assert.equal(store.category, 'restaurantes')
        assert.equal(store.phone, '(73) 3333-4444')
        assert.equal(store.status, StoreStatus.PENDING)
        assert.equal(store.isOpen, false)
        assert.equal(store.statusReason, '')
        assert.equal(store.statusChangedAt, null)
        assert.equal(store.location, null)
    })

    it('exige o aceite dos termos e guarda a versão aceita pelo dono', async () => {
        const error = expectError(await signup(signupBody({ acceptTerms: false })), 400, ErrorCode.VALIDATION_ERROR)
        assert.ok(error.details?.acceptTerms)
        assert.equal((await ctx.repos.store.list()).length, 1, 'nenhuma loja nova')

        const { owner } = await signedUpStore()
        const stored = await ctx.repos.users.findById(owner.user.id)
        assert.equal(stored?.termsVersion, TERMS_VERSION)
    })

    it('pede a categoria da loja, uma das que existem', async () => {
        for (const storeCategory of [undefined, '', 'padarias']) {
            const error = expectError(await signup(signupBody({ storeCategory })), 400, ErrorCode.VALIDATION_ERROR)
            assert.ok(error.details?.storeCategory, String(storeCategory))
        }
        assert.equal((await ctx.repos.store.list()).length, 1, 'nenhuma loja nova')
    })

    it('nome repetido ganha outro link', async () => {
        await signedUpStore()
        const { store } = await signedUpStore({ email: 'outra@pastelaria.com' })
        assert.equal(store.slug, 'pastelaria-da-rua-2')
    })

    it('e-mail já cadastrado não deixa loja sem dono', async () => {
        await ctx.seedUser({ email: 'carla@pastelaria.com' })
        const before = (await ctx.repos.store.list()).length

        expectError(await signup(), 409, ErrorCode.EMAIL_ALREADY_REGISTERED)
        assert.equal((await ctx.repos.store.list()).length, before)
    })

    it('pede o telefone do dono, a senha forte e recusa campos que não são da inscrição', async () => {
        const { phone: _phone, ...withoutPhone } = signupBody()
        expectError(await signup(withoutPhone), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await signup(signupBody({ password: 'fraca' })), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await signup(signupBody({ status: 'ACTIVE' })), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await signup(signupBody({ storeName: ' ' })), 400, ErrorCode.VALIDATION_ERROR)
        assert.equal((await ctx.repos.store.list()).length, 1)
    })

    it('avisa por e-mail cada ADMIN ativo, com o contato de quem se inscreveu', async () => {
        await ctx.seedUser({ role: UserRole.ADMIN, email: 'inativo@teste.com', isActive: false })
        await ctx.seedUser({ role: UserRole.CLIENTE, email: 'cliente@teste.com' })
        await signedUpStore()

        const mails = ctx.mail.storesOf('signup')
        assert.deepEqual(
            mails.map((mail) => mail.to.email),
            ['admin@teste.com']
        )
        const [mail] = mails
        assert.equal(mail?.store.name, 'Pastelaria da Rua')
        assert.deepEqual(mail?.owner, { name: 'Carla Dona', phone: '(73) 98888-1111' })
        assert.equal(mail?.reason, null)
        assert.equal(mail?.url, new URL('/admin/stores', ctx.config.appUrl).toString())
    })

    it('a inscrição vale mesmo com o e-mail fora do ar', async () => {
        ctx.mail.failNext = new Error('Brevo fora do ar')
        expectSuccess(await signup(), 201)
    })

    it('a loja inscrita não aparece na vitrine', async () => {
        const { store } = await signedUpStore()
        await seedProduct(store.id, 'Pastel de Queijo')
        assert.ok(!(await showcaseNames()).includes('Pastel de Queijo'))
    })

    it('divide o limite de tentativas com o cadastro de cliente', async () => {
        const limited = await startTestApp({ rateLimit: { registerMax: 2 } })
        try {
            const body = (email: string) => ({ ...signupBody({ email }) })
            expectSuccess(
                await limited.request('POST', '/api/auth/register', {
                    body: { name: 'Cliente', email: 'cli@teste.com', password: TEST_PASSWORD, acceptTerms: true },
                }),
                201
            )
            expectSuccess(await limited.request('POST', '/api/auth/register-store', { body: body('a@teste.com') }), 201)
            expectError(
                await limited.request('POST', '/api/auth/register-store', { body: body('b@teste.com') }),
                429,
                ErrorCode.RATE_LIMITED
            )
        } finally {
            await limited.close()
        }
    })
})

describe('decisão da plataforma sobre a loja', () => {
    it('só o ADMIN decide', async () => {
        const { store, owner } = await signedUpStore()
        withLocation(store.id)
        const customer = await ctx.loginAs(UserRole.CLIENTE)

        expectError(await decide(store.id, { status: 'ACTIVE' }, owner.accessToken), 403, ErrorCode.FORBIDDEN)
        expectError(await decide(store.id, { status: 'ACTIVE' }, customer.accessToken), 403, ErrorCode.FORBIDDEN)
        expectError(
            await ctx.request('PATCH', `/api/stores/${store.id}/status`, { body: { status: 'ACTIVE' } }),
            401,
            ErrorCode.UNAUTHENTICATED
        )
        assert.equal(ctx.repos.store.snapshot(store.id)?.status, StoreStatus.PENDING)
    })

    it('loja inexistente responde 404', async () => {
        expectError(
            await decide('00000000-0000-4000-8000-000000000000', { status: 'ACTIVE' }),
            404,
            ErrorCode.NOT_FOUND
        )
        expectError(await decide('nao-e-um-id', { status: 'ACTIVE' }), 404, ErrorCode.NOT_FOUND)
    })

    it('não aprova sem o endereço no mapa', async () => {
        const { store } = await signedUpStore()
        invalidOperation(await decide(store.id, { status: 'ACTIVE' }))
        assert.equal(ctx.repos.store.snapshot(store.id)?.status, StoreStatus.PENDING)
        assert.equal(ctx.mail.storeMails.filter((mail) => mail.kind !== 'signup').length, 0)
    })

    it('aprova: vai para a vitrine, guarda a data e avisa o lojista', async () => {
        const { store } = await signedUpStore()
        withLocation(store.id)
        await seedProduct(store.id, 'Pastel de Carne')

        const approved = await decided(store.id, { status: 'ACTIVE' })
        assert.equal(approved.status, StoreStatus.ACTIVE)
        assert.equal(approved.statusReason, '')
        assert.equal(approved.statusChangedAt, ctx.clock.now().toISOString())
        assert.ok((await showcaseNames()).includes('Pastel de Carne'))

        const [mail] = ctx.mail.storesOf('approved')
        assert.equal(mail?.to.email, 'carla@pastelaria.com')
        assert.equal(mail?.reason, null)
        assert.equal(mail?.url, new URL('/painel/store', ctx.config.appUrl).toString())
    })

    it('recusa com motivo, que o lojista vê no painel e recebe por e-mail', async () => {
        const { store, owner } = await signedUpStore()
        expectError(await decide(store.id, { status: 'REJECTED' }), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await decide(store.id, { status: 'REJECTED', reason: 'ok' }), 400, ErrorCode.VALIDATION_ERROR)

        await decided(store.id, { status: 'REJECTED', reason: '  Não atendemos   esse bairro ainda. ' })
        const seen = expectSuccess<{ store: PanelStoreBody }>(
            await call('GET', `/api/stores/${store.id}`, owner.accessToken),
            200
        ).store
        assert.equal(seen.status, StoreStatus.REJECTED)
        assert.equal(seen.statusReason, 'Não atendemos esse bairro ainda.')

        const [mail] = ctx.mail.storesOf('rejected')
        assert.equal(mail?.to.email, 'carla@pastelaria.com')
        assert.equal(mail?.reason, 'Não atendemos esse bairro ainda.')
    })

    it('aprovar não leva motivo; um status fora da lista é recusado', async () => {
        const { store } = await signedUpStore()
        withLocation(store.id)
        expectError(await decide(store.id, { status: 'ACTIVE', reason: 'Tudo certo.' }), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await decide(store.id, { status: 'PENDING' }), 400, ErrorCode.VALIDATION_ERROR)
        expectError(await decide(store.id, { status: 'APAGADA' }), 400, ErrorCode.VALIDATION_ERROR)
    })

    it('segue só os caminhos permitidos entre as situações', async () => {
        const { store } = await signedUpStore()
        withLocation(store.id)
        const reason = 'Motivo informado pela plataforma.'

        // aguardando: não se suspende o que nunca foi aprovado
        invalidOperation(await decide(store.id, { status: 'SUSPENDED', reason }))
        // recusada: pode ser aprovada depois (a loja resolveu o problema)
        await decided(store.id, { status: 'REJECTED', reason })
        invalidOperation(await decide(store.id, { status: 'REJECTED', reason }))
        invalidOperation(await decide(store.id, { status: 'SUSPENDED', reason }))
        assert.equal((await decided(store.id, { status: 'ACTIVE' })).status, StoreStatus.ACTIVE)
        // na vitrine: só suspender
        invalidOperation(await decide(store.id, { status: 'ACTIVE' }))
        invalidOperation(await decide(store.id, { status: 'REJECTED', reason }))
        assert.equal((await decided(store.id, { status: 'SUSPENDED', reason })).statusReason, reason)
        // suspensa: só reativar, e o motivo some
        invalidOperation(await decide(store.id, { status: 'REJECTED', reason }))
        const reactivated = await decided(store.id, { status: 'ACTIVE' })
        assert.equal(reactivated.statusReason, '')

        assert.deepEqual(
            ctx.mail.storeMails.map((mail) => mail.kind),
            ['signup', 'rejected', 'approved', 'suspended', 'reactivated']
        )
    })

    it('suspensa: sai da vitrine e não recebe pedidos novos; o pedido em andamento continua', async () => {
        const lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID, email: 'loja1@teste.com' })
        withLocation(PRIMARY_STORE_ID)
        const product = await seedProduct(PRIMARY_STORE_ID, 'Banana Prata')
        const customer = await ctx.loginAs(UserRole.CLIENTE)
        const address = expectSuccess<{ address: { id: string } }>(
            await call('POST', '/api/addresses', customer.accessToken, { label: 'Casa', ...LOCATION }),
            201
        ).address
        const orderBody = { items: [{ productId: product.id, quantity: 1 }], addressId: address.id, paymentMethod: 'CASH' }
        const order = expectSuccess<{ order: { id: string } }>(
            await call('POST', '/api/orders', customer.accessToken, orderBody),
            201
        ).order

        await decided(PRIMARY_STORE_ID, { status: 'SUSPENDED', reason: 'Reclamações de atraso na entrega.' })

        assert.ok(!(await showcaseNames()).includes('Banana Prata'))
        expectError(await call('POST', '/api/orders', customer.accessToken, orderBody), 409, ErrorCode.ITEMS_UNAVAILABLE)
        const confirmed = expectSuccess<{ order: { status: string } }>(
            await call('POST', `/api/orders/${order.id}/confirm`, lojista.accessToken),
            200
        ).order
        assert.equal(confirmed.status, 'CONFIRMED')

        const [mail] = ctx.mail.storesOf('suspended')
        assert.equal(mail?.to.email, 'loja1@teste.com')
        assert.equal(mail?.reason, 'Reclamações de atraso na entrega.')
    })

    it('a decisão vale mesmo com o e-mail fora do ar', async () => {
        const { store } = await signedUpStore()
        withLocation(store.id)
        ctx.mail.failNext = new Error('Brevo fora do ar')
        assert.equal((await decided(store.id, { status: 'ACTIVE' })).status, StoreStatus.ACTIVE)
    })
})

describe('lista de lojas do ADMIN', () => {
    it('traz o checklist: produtos à venda e entregadores ativos de cada loja', async () => {
        const { store } = await signedUpStore()
        await seedProduct(store.id, 'Pastel de Queijo')
        await seedProduct(store.id, 'Pastel Oculto', false)
        await ctx.seedUser({ role: UserRole.ENTREGADOR, storeId: store.id })
        await ctx.seedUser({ role: UserRole.ENTREGADOR, storeId: store.id, isActive: false })
        // cadastro ainda em análise não conta
        await ctx.seedUser({ role: UserRole.ENTREGADOR, storeId: store.id, partner: { status: PartnerStatus.PENDING } })

        const stores = expectSuccess<{ stores: PanelStoreBody[] }>(
            await call('GET', '/api/stores', admin.accessToken),
            200
        ).stores
        const listed = stores.find((candidate) => candidate.id === store.id)
        assert.deepEqual(listed?.checklist, { activeProducts: 1, deliveryPartners: 1 })
        assert.equal(listed?.status, StoreStatus.PENDING)
        assert.deepEqual(stores.find((candidate) => candidate.id === PRIMARY_STORE_ID)?.checklist, {
            activeProducts: 0,
            deliveryPartners: 0,
        })
    })
})

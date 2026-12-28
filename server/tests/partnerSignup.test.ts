import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { PartnerStatus } from '../src/enums/PartnerStatus.js'
import { StoreStatus } from '../src/enums/StoreStatus.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Store } from '../src/generated/prisma/client.js'
import { TERMS_VERSION } from '../src/services/UserService.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import {
    expectError,
    expectSuccess,
    startTestApp,
    TEST_PASSWORD,
    type ApiResponse,
    type Session,
    type SessionBody,
    type TestContext,
    type UserBody,
} from './support/testApp.js'

// O entregador se cadastra sozinho (conta, veículo e documentos, para uma loja) e a
// loja confere: só depois de aprovado ele fica disponível e recebe pedidos.

// CPFs de exemplo, com os dígitos verificadores certos
const CPF = '529.982.247-25'
const OTHER_CPF = '111.444.777-35'

let ctx: TestContext
let lojista: Session
let store: Store

beforeEach(async () => {
    ctx = await startTestApp()
    store = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé', minOrderCents: 0 })
    lojista = await ctx.loginAs(UserRole.LOJISTA, { storeId: store.id, email: 'ze@burguer.com', name: 'Zé Dono' })
})

afterEach(async () => {
    await ctx.close()
})

// ---- ajudantes ----

const registration = (extra: Record<string, unknown> = {}) => ({
    name: 'João Entregador',
    phone: '(73) 98888-1111',
    vehicleType: 'bike',
    cpf: CPF,
    cnh: '02650306461',
    plate: 'abc-1d23',
    ...extra,
})

const signupBody = (extra: Record<string, unknown> = {}) => ({
    ...registration(),
    email: 'joao@entregas.com',
    password: TEST_PASSWORD,
    storeSlug: 'burguer-do-ze',
    acceptTerms: true,
    ...extra,
})

const call = (method: string, path: string, token: string | undefined, body?: unknown): Promise<ApiResponse> =>
    ctx.request(method, path, { token, body })

const signup = (extra: Record<string, unknown> = {}) =>
    call('POST', '/api/auth/register-partner', undefined, signupBody(extra))

const signedUp = async (extra: Record<string, unknown> = {}): Promise<SessionBody> =>
    expectSuccess<SessionBody>(await signup(extra), 201)

const decide = (id: string, body: Record<string, unknown>, token = lojista.accessToken) =>
    call('PATCH', `/api/users/delivery-partners/${id}/status`, token, body)

const approve = (id: string, token?: string) => decide(id, { status: PartnerStatus.APPROVED }, token)
const reject = (id: string, reason = 'A placa não confere com o documento.') =>
    decide(id, { status: PartnerStatus.REJECTED, reason })

const userOf = (res: ApiResponse): UserBody => expectSuccess<{ user: UserBody }>(res, 200).user
const profileOf = (res: ApiResponse) => {
    const profile = userOf(res).deliveryPartner
    assert.ok(profile)
    return profile
}

const setAvailable = (token: string, isAvailable = true) =>
    call('PATCH', '/api/users/me/availability', token, { isAvailable })
const sendRegistration = (token: string, extra: Record<string, unknown> = {}) =>
    call('PUT', '/api/users/me/partner-registration', token, registration(extra))

const invalidOperation = (res: ApiResponse) => expectError(res, 400, ErrorCode.INVALID_OPERATION)
const details = (res: ApiResponse) => expectError(res, 400, ErrorCode.VALIDATION_ERROR).details ?? {}

// pedido confirmado da loja, feito por um cliente novo
async function placeOrder(): Promise<{ id: string; customerToken: string }> {
    const customer = await ctx.loginAs(UserRole.CLIENTE)
    const product = await ctx.repos.products.create({
        storeId: store.id,
        name: 'X-Burguer',
        description: '',
        priceCents: 2500,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/produto.jpg',
        unit: 'un',
        isAvailable: true,
        isOrganic: false,
        isActive: true,
        searchText: 'x-burguer',
    })
    const address = expectSuccess<{ address: { id: string } }>(
        await call('POST', '/api/addresses', customer.accessToken, {
            label: 'Casa',
            address: 'Rua Severino Vieira, 45, Centro',
            city: 'Mucuri',
            state: 'BA',
            zip: '45930-000',
            lat: -18.0878,
            lng: -39.5514,
        }),
        201
    ).address
    const { order } = expectSuccess<{ order: { id: string } }>(
        await call('POST', '/api/orders', customer.accessToken, {
            items: [{ productId: product.id, quantity: 1 }],
            addressId: address.id,
            paymentMethod: 'CASH',
        }),
        201
    )
    expectSuccess(await call('POST', `/api/orders/${order.id}/confirm`, lojista.accessToken), 200)
    return { id: order.id, customerToken: customer.accessToken }
}

const assign = (orderId: string, partnerId: string) =>
    call('POST', `/api/orders/${orderId}/assign`, lojista.accessToken, { partnerId })

// ---- testes ----

describe('cadastro público do entregador: POST /api/auth/register-partner', () => {
    it('cria a conta em análise, já logada, com os documentos sem pontuação', async () => {
        const { user, accessToken } = await signedUp()

        assert.equal(user.role, UserRole.ENTREGADOR)
        const { id, ...profile } = user.deliveryPartner ?? { id: '' }
        assert.ok(id)
        assert.deepEqual(profile, {
            storeId: store.id,
            vehicleType: 'bike',
            isAvailable: false,
            status: PartnerStatus.PENDING,
            statusReason: '',
            statusChangedAt: null,
            cpf: '52998224725',
            cnh: '02650306461',
            plate: 'ABC1D23',
        })
        const stored = await ctx.repos.users.findById(user.id)
        assert.equal(stored?.termsVersion, TERMS_VERSION)
        assert.deepEqual(stored?.termsAcceptedAt, ctx.clock.now())
        expectSuccess(await call('GET', '/api/auth/me', accessToken), 200)
    })

    it('avisa os lojistas da loja, sem os documentos no e-mail', async () => {
        await ctx.seedUser({ role: UserRole.ADMIN, email: 'admin@teste.com' })
        await signedUp()

        assert.deepEqual(
            ctx.mail.partnerMails.map((mail) => ({ ...mail, to: mail.to.email })),
            [
                {
                    kind: 'signup',
                    to: 'ze@burguer.com',
                    store: { name: 'Burguer do Zé' },
                    partner: { name: 'João Entregador', phone: '(73) 98888-1111', vehicle: 'Moto' },
                    reason: null,
                    url: 'http://localhost:5173/painel/delivery-partners',
                },
            ]
        )
        assert.doesNotMatch(JSON.stringify(ctx.mail.partnerMails), /52998224725|02650306461|ABC1D23/)
    })

    it('loja sem lojista: quem recebe o aviso são os ADMINs', async () => {
        await ctx.seedUser({ role: UserRole.ADMIN, email: 'admin@teste.com' })
        await signedUp({ storeSlug: 'mucurifood' })

        const [mail] = ctx.mail.partnersOf('signup')
        assert.equal(mail?.to.email, 'admin@teste.com')
        assert.equal(mail?.url, 'http://localhost:5173/admin/delivery-partners')
    })

    it('o cadastro vale mesmo com o e-mail fora do ar', async () => {
        ctx.mail.failNext = new Error('Brevo fora do ar')
        const { user } = await signedUp()
        assert.ok(await ctx.repos.users.findById(user.id))
    })

    it('bicicleta não pede CNH nem placa, e não guarda as que vierem', async () => {
        const { user } = await signedUp({ vehicleType: 'bicycle', cnh: undefined, plate: undefined })
        assert.equal(user.deliveryPartner?.cpf, '52998224725')
        assert.equal(user.deliveryPartner?.cnh, null)

        const other = await signedUp({ vehicleType: 'bicycle', email: 'ana@entregas.com' })
        assert.equal(other.user.deliveryPartner?.cnh, null)
        assert.equal(other.user.deliveryPartner?.plate, null)
    })

    it('confere os documentos', async () => {
        for (const cpf of ['529.982.247-24', '111.111.111-11', '123', 'abc']) {
            assert.equal(details(await signup({ cpf })).cpf, 'CPF inválido.', cpf)
        }
        assert.match(details(await signup({ cnh: '123456' })).cnh ?? '', /11 números/)
        for (const plate of ['AB1234', 'ABCD123', '1234ABC']) {
            assert.match(details(await signup({ plate })).plate ?? '', /Placa inválida/, plate)
        }
        for (const vehicleType of ['bike', 'scooter', 'car']) {
            const missing = details(await signup({ vehicleType, cnh: undefined, plate: '' }))
            assert.equal(missing.cnh, 'Campo obrigatório.')
            assert.equal(missing.plate, 'Campo obrigatório.')
        }
        assert.equal((await signedUp({ plate: 'ABC 1234' })).user.deliveryPartner?.plate, 'ABC1234')
    })

    it('exige o aceite dos termos e recusa campos de quem decide', async () => {
        assert.ok(details(await signup({ acceptTerms: false })).acceptTerms)
        const refused = details(await signup({ role: UserRole.ADMIN, status: PartnerStatus.APPROVED, isAvailable: true }))
        for (const field of ['role', 'status', 'isAvailable']) assert.equal(refused[field], 'Campo não permitido.')
        assert.equal(await ctx.repos.users.findByEmail('joao@entregas.com'), null)
    })

    it('recusa e-mail repetido e loja que não recebe cadastros', async () => {
        await signedUp()
        expectError(await signup(), 409, ErrorCode.EMAIL_ALREADY_REGISTERED)

        ctx.repos.store.add({ slug: 'suspensa', name: 'Suspensa', status: StoreStatus.SUSPENDED })
        for (const storeSlug of ['suspensa', 'nao-existe', 'Link Errado']) {
            const res = await signup({ storeSlug, email: 'ana@entregas.com' })
            assert.equal(details(res).storeSlug, 'Escolha uma loja da lista.', storeSlug)
        }
        assert.equal(await ctx.repos.users.findByEmail('ana@entregas.com'), null, 'a conta não é criada')
    })
})

describe('convite da loja: GET /api/showcase/stores/:slug/partner-invite', () => {
    const invite = (slug: string) => call('GET', `/api/showcase/stores/${slug}/partner-invite`, undefined)

    it('devolve só o nome, também da loja que ainda espera a aprovação', async () => {
        assert.deepEqual(expectSuccess<{ store: unknown }>(await invite('burguer-do-ze'), 200).store, {
            slug: 'burguer-do-ze',
            name: 'Burguer do Zé',
        })
        ctx.repos.store.add({ slug: 'nova', name: 'Nova', status: StoreStatus.PENDING })
        expectSuccess(await invite('nova'), 200)
        assert.equal((await signedUp({ storeSlug: 'nova' })).user.deliveryPartner?.status, PartnerStatus.PENDING)

        ctx.repos.store.add({ slug: 'recusada', name: 'Recusada', status: StoreStatus.REJECTED })
        expectError(await invite('recusada'), 404, ErrorCode.NOT_FOUND)
        expectError(await invite('nao-existe'), 404, ErrorCode.NOT_FOUND)
    })
})

describe('enquanto a loja não aprova', () => {
    it('não fica disponível nem recebe pedido, mesmo que o banco diga que está disponível', async () => {
        const { user, accessToken } = await signedUp()
        assert.match(invalidOperation(await setAvailable(accessToken)).message, /não aprovou/)
        // desligar é sempre permitido
        assert.equal(profileOf(await setAvailable(accessToken, false)).isAvailable, false)

        const order = await placeOrder()
        await ctx.repos.users.setAvailability(user.id, true)
        assert.match(details(await assign(order.id, user.id)).partnerId ?? '', /não foi aprovado/)
    })
})

describe('decisão da loja: PATCH /api/users/delivery-partners/:id/status', () => {
    it('aprovado, fica disponível e recebe pedidos; o cliente não vê os documentos', async () => {
        const { user, accessToken } = await signedUp()

        const approved = profileOf(await approve(user.id))
        assert.equal(approved.status, PartnerStatus.APPROVED)
        assert.equal(approved.isAvailable, false, 'quem liga a disponibilidade é ele')
        assert.equal(approved.statusChangedAt, ctx.clock.now().toISOString())
        const [mail] = ctx.mail.partnersOf('approved')
        assert.equal(mail?.to.email, 'joao@entregas.com')
        assert.equal(mail?.url, 'http://localhost:5173/delivery')

        assert.equal(profileOf(await setAvailable(accessToken)).isAvailable, true)
        const order = await placeOrder()
        expectSuccess(await assign(order.id, user.id), 200)
        const seen = await call('GET', `/api/orders/${order.id}`, order.customerToken)
        expectSuccess(seen, 200)
        assert.match(JSON.stringify(seen.json), /João Entregador/)
        assert.doesNotMatch(JSON.stringify(seen.json), /52998224725|02650306461|ABC1D23/)
    })

    it('a loja vê os documentos na lista; outra loja não alcança o cadastro', async () => {
        const { user } = await signedUp()
        const list = expectSuccess<{ items: UserBody[] }>(await call('GET', '/api/users', lojista.accessToken), 200)
        assert.equal(list.items[0]?.deliveryPartner?.cpf, '52998224725')

        const other = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
        expectError(await approve(user.id, other.accessToken), 404, ErrorCode.NOT_FOUND)
        const others = expectSuccess<{ items: UserBody[] }>(await call('GET', '/api/users', other.accessToken), 200)
        assert.equal(others.items.length, 0)
    })

    it('ADMIN decide por qualquer loja; cliente e entregador, nunca', async () => {
        const { user, accessToken } = await signedUp()
        const customer = await ctx.loginAs(UserRole.CLIENTE)
        for (const token of [accessToken, customer.accessToken]) {
            expectError(await approve(user.id, token), 403, ErrorCode.FORBIDDEN)
        }
        expectError(await approve(user.id, ''), 401, ErrorCode.UNAUTHENTICATED)

        const admin = await ctx.loginAs(UserRole.ADMIN)
        assert.equal(profileOf(await approve(user.id, admin.accessToken)).status, PartnerStatus.APPROVED)
    })

    it('recusar pede o motivo, que aparece para ele e no e-mail', async () => {
        const { user, accessToken } = await signedUp()
        assert.ok(details(await decide(user.id, { status: PartnerStatus.REJECTED })).reason)
        assert.ok(details(await decide(user.id, { status: PartnerStatus.APPROVED, reason: 'ok' })).reason)
        assert.ok(details(await decide(user.id, { status: PartnerStatus.PENDING })).status)

        userOf(await reject(user.id, 'CNH vencida.'))
        const me = profileOf(await call('GET', '/api/auth/me', accessToken))
        assert.deepEqual([me.status, me.statusReason], [PartnerStatus.REJECTED, 'CNH vencida.'])
        assert.equal(ctx.mail.partnersOf('rejected')[0]?.reason, 'CNH vencida.')
        invalidOperation(await setAvailable(accessToken))
        assert.match(invalidOperation(await reject(user.id)).message, /já foi recusado/)
    })

    it('a loja pode aprovar depois de recusar; aprovado sai só pela desativação', async () => {
        const { user } = await signedUp()
        userOf(await reject(user.id))
        const approved = profileOf(await approve(user.id))
        assert.deepEqual([approved.status, approved.statusReason], [PartnerStatus.APPROVED, ''])
        assert.match(invalidOperation(await reject(user.id)).message, /desative a conta/)
        invalidOperation(await approve(user.id))
    })
})

describe('correção do cadastro: PUT /api/users/me/partner-registration', () => {
    it('recusado, corrige e volta para a análise; a loja é avisada uma vez', async () => {
        const { user, accessToken } = await signedUp()
        userOf(await reject(user.id))

        const fixed = userOf(await sendRegistration(accessToken, { plate: 'XYZ9A88', name: 'João da Silva' }))
        assert.equal(fixed.name, 'João da Silva')
        assert.deepEqual(
            [fixed.deliveryPartner?.status, fixed.deliveryPartner?.statusReason, fixed.deliveryPartner?.plate],
            [PartnerStatus.PENDING, '', 'XYZ9A88']
        )
        assert.equal(ctx.mail.partnersOf('resubmitted')[0]?.to.email, 'ze@burguer.com')

        // outra correção antes de a loja olhar
        assert.equal(profileOf(await sendRegistration(accessToken, { plate: 'XYZ9A77' })).plate, 'XYZ9A77')
        assert.equal(ctx.mail.partnersOf('resubmitted').length, 1)
        assert.equal(details(await sendRegistration(accessToken, { cpf: '1' })).cpf, 'CPF inválido.')
    })

    it('quem já entregava antes completa os dados e continua aprovado e disponível', async () => {
        const partner = await ctx.loginAs(UserRole.ENTREGADOR, { storeId: store.id })
        expectSuccess(await setAvailable(partner.accessToken), 200)

        const profile = profileOf(await sendRegistration(partner.accessToken))
        assert.deepEqual([profile.status, profile.isAvailable, profile.cpf], [PartnerStatus.APPROVED, true, '52998224725'])
        assert.equal(ctx.mail.partnerMails.length, 0)
    })

    it('aprovado que muda o veículo ou um documento volta para a análise; o telefone, não', async () => {
        const { user, accessToken } = await signedUp()
        userOf(await approve(user.id))
        expectSuccess(await setAvailable(accessToken), 200)

        const samePapers = userOf(await sendRegistration(accessToken, { phone: '(73) 97777-0000' }))
        assert.equal(samePapers.phone, '(73) 97777-0000')
        assert.equal(samePapers.deliveryPartner?.status, PartnerStatus.APPROVED)
        assert.equal(samePapers.deliveryPartner?.isAvailable, true)

        for (const change of [{ plate: 'NEW1A11' }, { cpf: OTHER_CPF }, { vehicleType: 'car' }, { vehicleType: 'bicycle' }]) {
            const changed = profileOf(await sendRegistration(accessToken, change))
            assert.deepEqual([changed.status, changed.isAvailable], [PartnerStatus.PENDING, false])
            userOf(await approve(user.id))
        }
        assert.equal(ctx.mail.partnersOf('resubmitted').length, 4)
    })

    it('com entrega em andamento, não troca os documentos no meio do caminho', async () => {
        const { user, accessToken } = await signedUp()
        userOf(await approve(user.id))
        expectSuccess(await setAvailable(accessToken), 200)
        const order = await placeOrder()
        expectSuccess(await assign(order.id, user.id), 200)

        assert.match(invalidOperation(await sendRegistration(accessToken, { plate: 'NEW1A11' })).message, /entregas em andamento/)
        assert.equal(ctx.repos.users.partnerByProfileId(user.deliveryPartner?.id ?? '')?.profile.plate, 'ABC1D23')
    })

    it('só o entregador, no próprio cadastro', async () => {
        const customer = await ctx.loginAs(UserRole.CLIENTE)
        for (const token of [customer.accessToken, lojista.accessToken]) {
            expectError(await sendRegistration(token), 403, ErrorCode.FORBIDDEN)
        }
        expectError(await call('PUT', '/api/users/me/partner-registration', undefined, registration()), 401, ErrorCode.UNAUTHENTICATED)
    })
})

describe('LGPD', () => {
    it('a cópia dos dados do entregador traz os documentos', async () => {
        const { accessToken } = await signedUp()
        const data = expectSuccess<{ account: UserBody }>(await call('GET', '/api/auth/my-data', accessToken), 200)
        assert.equal(data.account.deliveryPartner?.cpf, '52998224725')
        assert.equal(data.account.deliveryPartner?.plate, 'ABC1D23')
    })
})

import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp } from '../../src/app.js'
import type { AppConfig, AuthConfig, PaymentsConfig, RateLimitConfig } from '../../src/config/env.js'
import { PartnerStatus } from '../../src/enums/PartnerStatus.js'
import { UserRole } from '../../src/enums/UserRole.js'
import type { ErrorCode } from '../../src/errors/AppError.js'
import type {
    MailService,
    OrderMailKind,
    OrderUpdateMail,
    PartnerMailKind,
    PartnerUpdateMail,
    PasswordResetMail,
    StoreMailKind,
    StoreUpdateMail,
} from '../../src/services/MailService.js'
import type { NewDeliveryPartnerData } from '../../src/repositories/UserRepository.js'
import type { PushSubscriptionData } from '../../src/repositories/PushSubscriptionRepository.js'
import type { PushMessage, PushResult, PushSender } from '../../src/services/PushSender.js'
import type { UserWithProfile } from '../../src/types/auth.js'
import { hashPassword } from '../../src/utils/password.js'
import { REFRESH_COOKIE_NAME } from '../../src/utils/refreshCookie.js'
import { TokenCipher } from '../../src/utils/tokenCipher.js'
import { FakeGeoProvider } from './fakeGeoProvider.js'
import { FakeImageStorage } from './fakeImageStorage.js'
import { FakePaymentGateway, FakeSellerAuth, TEST_SELLER_ID, TEST_SELLER_TOKEN } from './fakePaymentGateway.js'
import {
    createInMemoryRepositories,
    PRIMARY_STORE_ID,
    type InMemoryRateLimitRepository,
    type InMemoryRepositories,
} from './inMemoryRepositories.js'

export const TEST_PASSWORD = 'Senha123'
export const MINUTE_MS = 60_000
export const DAY_MS = 24 * 60 * MINUTE_MS
// segredo dos webhooks do Mercado Pago falso
export const TEST_WEBHOOK_SECRET = 'segredo-do-webhook-de-teste'
export const TEST_CHECK_SECRET = 'senha-da-tarefa-agendada-de-teste'
// cifra os tokens das lojas nos testes
const TEST_TOKEN_KEY = 'chave-de-teste-com-mais-de-32-caracteres'

// ---- formatos das respostas da API, para os testes ----

export interface UserBody {
    id: string
    name: string
    email: string
    role: UserRole
    isActive: boolean
    phone: string
    avatar: string
    lastLoginAt: string | null
    deliveryPartner: {
        id: string
        storeId: string
        vehicleType: string
        isAvailable: boolean
        status: PartnerStatus
        statusReason: string
        statusChangedAt: string | null
        cpf: string | null
        cnh: string | null
        plate: string | null
    } | null
}

export interface SessionBody {
    user: UserBody
    accessToken: string
    tokenType: string
    expiresIn: number
}

export interface ErrorBody {
    code: ErrorCode
    message: string
    details?: Record<string, string>
}

export interface ApiResponse {
    status: number
    json: unknown
    setCookie: string | undefined
    refreshCookie: string | undefined
    cookieCleared: boolean
}

export interface Session extends SessionBody {
    refreshToken: string
}

export const expectSuccess = <T>(res: ApiResponse, status: number): T => {
    assert.equal(res.status, status, `esperado ${status}, recebido ${res.status}: ${JSON.stringify(res.json)}`)
    const body = res.json as { success: boolean; data: T }
    assert.equal(body.success, true)
    return body.data
}

export const expectError = (res: ApiResponse, status: number, code: ErrorCode): ErrorBody => {
    assert.equal(res.status, status, `esperado ${status}, recebido ${res.status}: ${JSON.stringify(res.json)}`)
    const body = res.json as { success: boolean; error: ErrorBody }
    assert.equal(body.success, false)
    assert.equal(body.error.code, code)
    return body.error
}

// ---- dublês ----

export class TestClock {
    private current: number

    constructor(start: Date) {
        this.current = start.getTime()
    }

    now = (): Date => new Date(this.current)

    advance(ms: number): void {
        this.current += ms
    }
}

export class FakeMailService implements MailService {
    readonly sent: PasswordResetMail[] = []

    // avisos de pedido (o "sent" continua só com os de senha)
    readonly orderMails: OrderUpdateMail[] = []
    // avisos de loja: inscrição (para os ADMINs) e decisões (para os lojistas)
    readonly storeMails: StoreUpdateMail[] = []
    // cadastro de entregador: para a loja e, com a decisão, para ele
    readonly partnerMails: PartnerUpdateMail[] = []
    // com um erro aqui, o próximo envio falha (como um provedor fora do ar)
    failNext: Error | null = null

    async sendPasswordReset(mail: PasswordResetMail): Promise<void> {
        this.throwIfFailing()
        this.sent.push(mail)
    }

    async sendOrderUpdate(mail: OrderUpdateMail): Promise<void> {
        this.throwIfFailing()
        this.orderMails.push(mail)
    }

    async sendStoreUpdate(mail: StoreUpdateMail): Promise<void> {
        this.throwIfFailing()
        this.storeMails.push(mail)
    }

    async sendPartnerUpdate(mail: PartnerUpdateMail): Promise<void> {
        this.throwIfFailing()
        this.partnerMails.push(mail)
    }

    partnersOf(kind: PartnerMailKind): PartnerUpdateMail[] {
        return this.partnerMails.filter((mail) => mail.kind === kind)
    }

    storesOf(kind: StoreMailKind): StoreUpdateMail[] {
        return this.storeMails.filter((mail) => mail.kind === kind)
    }

    ordersOf(kind: OrderMailKind): OrderUpdateMail[] {
        return this.orderMails.filter((mail) => mail.kind === kind)
    }

    private throwIfFailing(): void {
        const error = this.failNext
        if (!error) return
        this.failNext = null
        throw error
    }

    lastResetToken(): string {
        const mail = this.sent[this.sent.length - 1]
        assert.ok(mail, 'nenhum e-mail de redefinição foi enviado')
        const token = new URL(mail.resetUrl).searchParams.get('token')
        assert.ok(token, 'o link não tem token')
        return token
    }
}

// Web Push falso: guarda o que seria enviado a cada aparelho
export class FakePushSender implements PushSender {
    readonly sent: { endpoint: string; message: PushMessage }[] = []
    // aparelhos que cancelaram as notificações: o serviço de push responde 410
    readonly gone = new Set<string>()
    failNext: Error | null = null

    async send(subscription: PushSubscriptionData, message: PushMessage): Promise<PushResult> {
        const error = this.failNext
        if (error) {
            this.failNext = null
            throw error
        }
        if (this.gone.has(subscription.endpoint)) return 'gone'
        this.sent.push({ endpoint: subscription.endpoint, message })
        return 'sent'
    }

    to(endpoint: string): PushMessage[] {
        return this.sent.filter((item) => item.endpoint === endpoint).map((item) => item.message)
    }
}

// chave pública VAPID de mentira (só o formato importa: o envio é o FakePushSender)
export const TEST_VAPID_PUBLIC_KEY = `B${'A'.repeat(86)}`

export interface TestOverrides {
    auth?: Partial<AuthConfig>
    rateLimit?: Partial<RateLimitConfig>
    // pasta com um build falso do front, para testar a entrega do site
    clientDistDir?: string
    // mercadoPago: null desliga o pagamento online
    payments?: Partial<PaymentsConfig>
    // false: servidor sem as chaves VAPID (notificações desligadas)
    push?: boolean
    // false: servidor sem o armazenamento de fotos
    images?: boolean
    // a mesma tabela em dois apps simula duas instâncias da API
    rateLimits?: InMemoryRateLimitRepository
}

export const createTestConfig = (overrides: TestOverrides = {}): AppConfig => ({
    nodeEnv: 'test',
    port: 0,
    corsOrigins: ['http://localhost:5173'],
    appUrl: 'http://localhost:5173',
    trustProxy: 0,
    cookie: { secure: false, sameSite: 'strict' },
    auth: {
        accessTokenSecret: 'segredo-de-teste-com-mais-de-32-caracteres',
        accessTokenTtlSeconds: 15 * 60,
        refreshTokenTtlMs: 7 * DAY_MS,
        passwordResetTtlMs: 30 * MINUTE_MS,
        bcryptRounds: 4, // rápido nos testes; produção usa 12
        maxFailedLoginAttempts: 5,
        lockoutDurationMs: 15 * MINUTE_MS,
        ...overrides.auth,
    },
    rateLimit: {
        windowMs: 15 * MINUTE_MS,
        loginMax: 1000,
        registerMax: 1000,
        passwordResetMax: 1000,
        sessionMax: 1000,
        locationPerMinute: 1000,
        geoSearchPerMinute: 1000,
        imageUploadsPerHour: 1000,
        ordersMax: 1000,
        cardRefusalsPerUser: 1000,
        cardRefusalsPerIp: 1000,
        ...overrides.rateLimit,
    },
    orders: {
        deliveryCodeMaxAttempts: 5,
        deliveryCodeLockMs: 15 * MINUTE_MS,
    },
    payments: {
        mercadoPago: {
            publicKey: 'TEST-public-key',
            clientId: '4934588586838432',
            clientSecret: 'segredo-da-aplicacao',
            tokenKey: TEST_TOKEN_KEY,
            webhookSecret: TEST_WEBHOOK_SECRET,
            // nunca chamados: os testes usam o Mercado Pago falso
            apiUrl: 'http://127.0.0.1:9',
            authUrl: 'http://127.0.0.1:9',
            testMode: false,
        },
        pixExpirationMinutes: 30,
        cardMaxInstallments: 1,
        checkSecret: TEST_CHECK_SECRET,
        ...overrides.payments,
    },
    // os testes usam o FakeMailService, não o Brevo
    mail: { brevo: null, waitForDelivery: false },
    push: {
        vapid:
            overrides.push === false
                ? null
                : { publicKey: TEST_VAPID_PUBLIC_KEY, privateKey: 'A'.repeat(43), subject: 'mailto:teste@teste.com' },
    },
    // os testes usam o FakeImageStorage, não o Vercel Blob
    images: { blob: null },
    // nunca chamados: os testes usam o FakeGeoProvider
    geo: {
        cepUrl: 'http://127.0.0.1:9',
        searchUrl: 'http://127.0.0.1:9',
        routeUrl: 'http://127.0.0.1:9',
        userAgent: 'MucuriFood-teste',
        timeoutMs: 1000,
    },
    clientDistDir: overrides.clientDistDir,
})

export interface SeedOptions {
    role?: UserRole
    email?: string
    name?: string
    password?: string
    isActive?: boolean
    vehicleType?: string
    // entregador: situação e documentos (padrão: aprovado e sem documentos, como os antigos)
    partner?: Partial<Pick<NewDeliveryPartnerData, 'status' | 'cpf' | 'cnh' | 'plate'>>
    // entregador ou lojista: a loja em que trabalha (padrão: a loja principal)
    storeId?: string
}

export interface RequestOptions {
    body?: unknown
    rawBody?: string
    // corpo binário (foto); o content-type vai em headers
    bytes?: Uint8Array<ArrayBuffer>
    token?: string
    authorization?: string
    refreshToken?: string
    headers?: Record<string, string>
}

// Aplicação real (rotas, middlewares, services) numa porta livre,
// com repositórios em memória, relógio controlado e e-mail falso.
export class TestContext {
    private sequence = 0

    constructor(
        readonly baseUrl: string,
        private readonly server: Server,
        readonly repos: InMemoryRepositories,
        readonly mail: FakeMailService,
        readonly clock: TestClock,
        readonly config: AppConfig,
        readonly gateway: FakePaymentGateway,
        readonly geo: FakeGeoProvider,
        readonly push: FakePushSender,
        readonly images: FakeImageStorage,
        readonly sellerAuth: FakeSellerAuth
    ) {}

    async request(method: string, path: string, options: RequestOptions = {}): Promise<ApiResponse> {
        const headers: Record<string, string> = { ...options.headers }
        let body: string | Uint8Array<ArrayBuffer> | undefined = options.bytes
        if (options.rawBody !== undefined || options.body !== undefined) {
            headers['content-type'] = 'application/json'
            body = options.rawBody ?? JSON.stringify(options.body)
        }
        if (options.token) headers.authorization = `Bearer ${options.token}`
        if (options.authorization) headers.authorization = options.authorization
        if (options.refreshToken) headers.cookie = `${REFRESH_COOKIE_NAME}=${options.refreshToken}`

        const res = await fetch(`${this.baseUrl}${path}`, { method, headers, body })
        const text = await res.text()
        let json: unknown = text
        try {
            json = JSON.parse(text)
        } catch {
            // resposta que não é JSON (ex.: GET /)
        }

        const setCookie = res.headers.getSetCookie().find((cookie) => cookie.startsWith(`${REFRESH_COOKIE_NAME}=`))
        const cookieValue = setCookie?.slice(REFRESH_COOKIE_NAME.length + 1).split(';')[0]
        return {
            status: res.status,
            json,
            setCookie,
            refreshCookie: cookieValue ? decodeURIComponent(cookieValue) : undefined,
            cookieCleared: cookieValue === '',
        }
    }

    // cria o usuário direto no repositório (como se já existisse no banco)
    async seedUser(options: SeedOptions = {}): Promise<UserWithProfile> {
        const role = options.role ?? UserRole.CLIENTE
        this.sequence += 1
        const user = await this.repos.users.create({
            name: options.name ?? `Teste ${role}`,
            email: options.email ?? `${role.toLowerCase()}-${this.sequence}@teste.com`,
            passwordHash: await hashPassword(options.password ?? TEST_PASSWORD, this.config.auth.bcryptRounds),
            role,
            phone: '(33) 99999-0000',
            deliveryPartner:
                role === UserRole.ENTREGADOR
                    ? {
                          vehicleType: options.vehicleType ?? 'bike',
                          storeId: options.storeId ?? PRIMARY_STORE_ID,
                          status: PartnerStatus.APPROVED,
                          cpf: null,
                          cnh: null,
                          plate: null,
                          ...options.partner,
                      }
                    : undefined,
            storeManager: role === UserRole.LOJISTA ? { storeId: options.storeId ?? PRIMARY_STORE_ID } : undefined,
        })
        return options.isActive === false ? this.repos.users.setActive(user.id, false) : user
    }

    async login(email: string, password = TEST_PASSWORD): Promise<Session> {
        const res = await this.request('POST', '/api/auth/login', { body: { email, password } })
        const data = expectSuccess<SessionBody>(res, 200)
        assert.ok(res.refreshCookie, 'o login deveria definir o cookie do refresh token')
        return { ...data, refreshToken: res.refreshCookie }
    }

    async loginAs(role: UserRole, options: Omit<SeedOptions, 'role'> = {}): Promise<Session & { record: UserWithProfile }> {
        const record = await this.seedUser({ ...options, role })
        const session = await this.login(record.email, options.password)
        return { ...session, record }
    }

    // a loja já autorizou a conta dela do Mercado Pago (como no fim do OAuth);
    // devolve o id da conta
    async connectSeller(
        storeId = PRIMARY_STORE_ID,
        { sellerId = TEST_SELLER_ID, accessToken = TEST_SELLER_TOKEN, refreshToken = null as string | null, days = 180 } = {}
    ): Promise<string> {
        this.gateway.sellers.set(accessToken, sellerId)
        const cipher = new TokenCipher(TEST_TOKEN_KEY)
        const context = `${storeId}:${sellerId}`
        const account = await this.repos.paymentAccounts.connect({
            storeId,
            providerUserId: sellerId,
            accessToken: cipher.encrypt(accessToken, context),
            refreshToken: refreshToken && cipher.encrypt(refreshToken, context),
            expiresAt: new Date(this.clock.now().getTime() + days * DAY_MS),
            connectedAt: this.clock.now(),
        })
        return account.id
    }

    async close(): Promise<void> {
        this.server.closeAllConnections()
        this.server.close()
        await once(this.server, 'close')
    }
}

export async function startTestApp(overrides: TestOverrides = {}): Promise<TestContext> {
    const config = createTestConfig(overrides)
    const repos = createInMemoryRepositories(overrides.rateLimits)
    const mail = new FakeMailService()
    const clock = new TestClock(new Date('2026-12-12T12:00:00.000Z'))
    const gateway = new FakePaymentGateway()
    const sellerAuth = new FakeSellerAuth()
    const geo = new FakeGeoProvider()
    const push = new FakePushSender()
    const images = new FakeImageStorage()

    const app = createApp({
        config,
        repositories: repos,
        mailService: mail,
        clock: clock.now,
        paymentGateway: gateway,
        sellerAuth,
        geoProvider: geo,
        pushSender: overrides.push === false ? null : push,
        imageStorage: overrides.images === false ? null : images,
    })
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo

    return new TestContext(`http://127.0.0.1:${port}`, server, repos, mail, clock, config, gateway, geo, push, images, sellerAuth)
}

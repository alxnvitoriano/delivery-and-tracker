import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import jwt from 'jsonwebtoken'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import { TERMS_VERSION } from '../src/services/UserService.js'
import { generateOpaqueToken } from '../src/utils/token.js'
import {
    DAY_MS,
    expectError,
    expectSuccess,
    MINUTE_MS,
    startTestApp,
    TEST_PASSWORD,
    type SessionBody,
    type TestContext,
    type UserBody,
} from './support/testApp.js'

let ctx: TestContext

beforeEach(async () => {
    ctx = await startTestApp()
})

afterEach(async () => {
    await ctx.close()
})

// o cadastro pede o aceite dos termos; os testes do aceite mandam o corpo cru
const registerRaw = (body: unknown) => ctx.request('POST', '/api/auth/register', { body })
const register = (body: Record<string, unknown>) => registerRaw({ acceptTerms: true, ...body })
const login = (email: string, password: string) => ctx.request('POST', '/api/auth/login', { body: { email, password } })
const me = (token: string) => ctx.request('GET', '/api/auth/me', { token })
const refresh = (refreshToken?: string) => ctx.request('POST', '/api/auth/refresh', { refreshToken })

describe('cadastro de clientes: POST /api/auth/register', () => {
    it('cadastra um cliente, normaliza os dados e abre a sessão', async () => {
        const res = await register({ name: '  Maria   Silva ', email: ' Maria@Exemplo.COM ', password: 'Senha123' })

        const data = expectSuccess<SessionBody>(res, 201)
        assert.equal(data.user.role, UserRole.CLIENTE)
        assert.equal(data.user.name, 'Maria Silva')
        assert.equal(data.user.email, 'maria@exemplo.com')
        assert.equal(data.tokenType, 'Bearer')
        assert.equal(data.expiresIn, 15 * 60)
        assert.ok(data.accessToken)

        assert.ok(res.refreshCookie, 'deveria definir o cookie do refresh token')
        assert.match(res.setCookie ?? '', /HttpOnly/i)
        assert.match(res.setCookie ?? '', /SameSite=Strict/i)
        assert.match(res.setCookie ?? '', /Path=\/api\/auth/i)
    })

    it('nunca devolve nem guarda a senha em texto puro', async () => {
        const res = await register({ name: 'Maria', email: 'maria@exemplo.com', password: 'Senha123' })
        expectSuccess<SessionBody>(res, 201)

        const raw = JSON.stringify(res.json)
        assert.ok(!raw.includes('Senha123'))
        assert.ok(!raw.includes('password'))
        assert.ok(!raw.includes('tokenVersion'))

        const stored = await ctx.repos.users.findByEmail('maria@exemplo.com')
        assert.ok(stored)
        assert.notEqual(stored.password, 'Senha123')
        assert.match(stored.password, /^\$2[aby]\$/)
    })

    it('recusa e-mail já cadastrado com 409, sem diferenciar maiúsculas', async () => {
        expectSuccess(await register({ name: 'Maria', email: 'maria@exemplo.com', password: 'Senha123' }), 201)

        const res = await register({ name: 'Outra', email: 'MARIA@exemplo.com', password: 'Senha456' })
        expectError(res, 409, ErrorCode.EMAIL_ALREADY_REGISTERED)
    })

    it('valida os campos e devolve o erro de cada um', async () => {
        const error = expectError(
            await register({ name: 'A', email: 'nao-e-email', password: 'curta1' }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.ok(error.details?.name)
        assert.equal(error.details?.email, 'E-mail inválido.')
        assert.match(error.details?.password ?? '', /pelo menos 8/)
    })

    it('exige letras e números na senha', async () => {
        const error = expectError(
            await register({ name: 'Maria', email: 'maria@exemplo.com', password: 'SomenteLetras' }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(error.details?.password, 'A senha deve conter letras e números.')
    })

    it('exige o aceite dos termos e guarda quando e qual versão foi aceita', async () => {
        const body = { name: 'Maria', email: 'maria@exemplo.com', password: 'Senha123' }
        for (const acceptTerms of [undefined, false]) {
            const error = expectError(await registerRaw({ ...body, acceptTerms }), 400, ErrorCode.VALIDATION_ERROR)
            assert.ok(error.details?.acceptTerms)
        }
        assert.equal(
            expectError(await registerRaw({ ...body, acceptTerms: false }), 400, ErrorCode.VALIDATION_ERROR).details
                ?.acceptTerms,
            'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.'
        )
        assert.equal(await ctx.repos.users.findByEmail('maria@exemplo.com'), null)

        expectSuccess(await register(body), 201)
        const stored = await ctx.repos.users.findByEmail('maria@exemplo.com')
        assert.equal(stored?.termsVersion, TERMS_VERSION)
        assert.ok(stored?.termsAcceptedAt instanceof Date)
    })

    it('avisa quando faltam campos obrigatórios', async () => {
        const error = expectError(await register({}), 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(error.message, 'Por favor, preencha todos os campos!')
        assert.deepEqual(Object.keys(error.details ?? {}).sort(), ['email', 'name', 'password'])
    })

    it('impede o cadastro público como ADMIN ou ENTREGADOR', async () => {
        for (const role of [UserRole.ADMIN, UserRole.ENTREGADOR]) {
            const error = expectError(
                await register({ name: 'Intruso', email: 'intruso@exemplo.com', password: 'Senha123', role }),
                400,
                ErrorCode.VALIDATION_ERROR
            )
            assert.equal(error.details?.role, 'Campo não permitido.')
        }
        assert.equal(await ctx.repos.users.findByEmail('intruso@exemplo.com'), null)
    })

    it('recusa outros campos protegidos, como isActive', async () => {
        const error = expectError(
            await register({ name: 'Maria', email: 'maria@exemplo.com', password: 'Senha123', isActive: false }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(error.details?.isActive, 'Campo não permitido.')
    })
})

describe('login: POST /api/auth/login', () => {
    it('autentica com credenciais válidas e registra o último acesso', async () => {
        const user = await ctx.seedUser({ email: 'cliente@teste.com' })

        const res = await login('CLIENTE@teste.com', TEST_PASSWORD)

        const data = expectSuccess<SessionBody>(res, 200)
        assert.equal(data.user.id, user.id)
        assert.equal(data.user.role, UserRole.CLIENTE)
        assert.ok(data.user.lastLoginAt)
        assert.ok(res.refreshCookie)
    })

    it('responde o mesmo 401 para senha errada e para e-mail inexistente', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })

        const wrongPassword = expectError(await login('cliente@teste.com', 'Errada123'), 401, ErrorCode.INVALID_CREDENTIALS)
        const unknownEmail = expectError(await login('ninguem@teste.com', 'Errada123'), 401, ErrorCode.INVALID_CREDENTIALS)
        assert.equal(wrongPassword.message, unknownEmail.message)
    })

    it('bloqueia a conta após 5 senhas erradas, mesmo com a senha certa, e libera após 15 minutos', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })

        for (let attempt = 1; attempt <= 5; attempt++) {
            expectError(await login('cliente@teste.com', 'Errada123'), 401, ErrorCode.INVALID_CREDENTIALS)
        }
        expectError(await login('cliente@teste.com', TEST_PASSWORD), 429, ErrorCode.ACCOUNT_LOCKED)

        ctx.clock.advance(15 * MINUTE_MS + 1000)
        expectSuccess(await login('cliente@teste.com', TEST_PASSWORD), 200)
    })

    it('zera o contador de falhas depois de um login bem-sucedido', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })

        for (let attempt = 1; attempt <= 4; attempt++) await login('cliente@teste.com', 'Errada123')
        expectSuccess(await login('cliente@teste.com', TEST_PASSWORD), 200)
        for (let attempt = 1; attempt <= 4; attempt++) {
            expectError(await login('cliente@teste.com', 'Errada123'), 401, ErrorCode.INVALID_CREDENTIALS)
        }
        expectSuccess(await login('cliente@teste.com', TEST_PASSWORD), 200)
    })

    it('usuário desativado não consegue entrar', async () => {
        await ctx.seedUser({ email: 'inativo@teste.com', isActive: false })

        expectError(await login('inativo@teste.com', TEST_PASSWORD), 403, ErrorCode.USER_INACTIVE)
    })

    it('com a senha errada, o usuário desativado recebe o 401 genérico (o status não vaza)', async () => {
        await ctx.seedUser({ email: 'inativo@teste.com', isActive: false })

        expectError(await login('inativo@teste.com', 'Errada123'), 401, ErrorCode.INVALID_CREDENTIALS)
    })

    it('limita as tentativas por IP (429)', async () => {
        const limited = await startTestApp({ rateLimit: { loginMax: 3 } })
        try {
            for (let attempt = 1; attempt <= 3; attempt++) {
                const res = await limited.request('POST', '/api/auth/login', {
                    body: { email: `alvo${attempt}@teste.com`, password: 'Errada123' },
                })
                expectError(res, 401, ErrorCode.INVALID_CREDENTIALS)
            }
            const blocked = await limited.request('POST', '/api/auth/login', {
                body: { email: 'alvo4@teste.com', password: 'Errada123' },
            })
            expectError(blocked, 429, ErrorCode.RATE_LIMITED)
        } finally {
            await limited.close()
        }
    })
})

describe('rotas protegidas: GET /api/auth/me', () => {
    it('sem token responde 401', async () => {
        expectError(await ctx.request('GET', '/api/auth/me'), 401, ErrorCode.UNAUTHENTICATED)
    })

    it('recusa token malformado ou esquema diferente de Bearer', async () => {
        for (const authorization of ['Bearer abc.def.ghi', 'Basic dXNlcjpzZW5oYQ==', 'Bearer', 'Bearer a b']) {
            expectError(await ctx.request('GET', '/api/auth/me', { authorization }), 401, ErrorCode.TOKEN_INVALID)
        }
    })

    it('recusa token assinado com outro segredo, mesmo dizendo ser ADMIN', async () => {
        const user = await ctx.seedUser()
        const forged = jwt.sign({ role: UserRole.ADMIN, tv: 0 }, 'outro-segredo-qualquer-com-mais-de-32-caracteres', {
            subject: user.id,
            issuer: 'mucurifood-api',
            audience: 'mucurifood-app',
            expiresIn: 900,
        })

        expectError(await me(forged), 401, ErrorCode.TOKEN_INVALID)
    })

    it('recusa token sem assinatura (alg "none")', async () => {
        const user = await ctx.seedUser()
        const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
        const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
            sub: user.id,
            role: UserRole.ADMIN,
            tv: 0,
            iss: 'mucurifood-api',
            aud: 'mucurifood-app',
        })}.`

        expectError(await me(unsigned), 401, ErrorCode.TOKEN_INVALID)
    })

    it('recusa token expirado', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)

        ctx.clock.advance(15 * MINUTE_MS + 1000)

        expectError(await me(session.accessToken), 401, ErrorCode.TOKEN_EXPIRED)
    })

    it('com token válido devolve os dados do próprio usuário, sem campos sensíveis', async () => {
        const session = await ctx.loginAs(UserRole.ENTREGADOR)

        const { user } = expectSuccess<{ user: UserBody }>(await me(session.accessToken), 200)
        assert.equal(user.id, session.record.id)
        assert.equal(user.role, UserRole.ENTREGADOR)
        assert.equal(user.deliveryPartner?.vehicleType, 'bike')
        for (const field of ['password', 'tokenVersion', 'failedLoginAttempts', 'lockedUntil']) {
            assert.ok(!(field in user), `não deveria expor ${field}`)
        }
    })
})

describe('renovação e revogação: POST /api/auth/refresh e /logout', () => {
    it('renova o access token e gira o refresh token', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)

        const res = await refresh(session.refreshToken)

        const data = expectSuccess<SessionBody>(res, 200)
        assert.ok(res.refreshCookie)
        assert.notEqual(res.refreshCookie, session.refreshToken)
        expectSuccess(await me(data.accessToken), 200)
    })

    it('reutilizar um refresh token já trocado revoga a sessão inteira', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)
        const rotated = await refresh(session.refreshToken)
        assert.ok(rotated.refreshCookie)

        // o token antigo reaparece (ex.: foi roubado): a família é revogada
        expectError(await refresh(session.refreshToken), 401, ErrorCode.TOKEN_REVOKED)
        // e o token legítimo mais recente também deixa de valer
        expectError(await refresh(rotated.refreshCookie), 401, ErrorCode.TOKEN_REVOKED)
    })

    it('sem cookie responde 401', async () => {
        expectError(await refresh(), 401, ErrorCode.UNAUTHENTICATED)
    })

    it('token desconhecido responde 401 e limpa o cookie', async () => {
        const res = await refresh(generateOpaqueToken())

        expectError(res, 401, ErrorCode.TOKEN_INVALID)
        assert.equal(res.cookieCleared, true)
    })

    it('refresh token expirado responde 401', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)

        ctx.clock.advance(7 * DAY_MS + MINUTE_MS)

        expectError(await refresh(session.refreshToken), 401, ErrorCode.TOKEN_EXPIRED)
    })

    it('não renova a sessão de um usuário desativado', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)
        await ctx.repos.users.setActive(session.record.id, false)

        expectError(await refresh(session.refreshToken), 403, ErrorCode.USER_INACTIVE)
    })

    it('logout revoga o refresh token e limpa o cookie', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)

        const res = await ctx.request('POST', '/api/auth/logout', { refreshToken: session.refreshToken })

        expectSuccess(res, 200)
        assert.equal(res.cookieCleared, true)
        expectError(await refresh(session.refreshToken), 401, ErrorCode.TOKEN_REVOKED)
    })

    it('logout sem cookie também responde 200', async () => {
        expectSuccess(await ctx.request('POST', '/api/auth/logout'), 200)
    })
})

describe('recuperação de senha: /api/auth/forgot-password e /reset-password', () => {
    const forgot = (email: string) => ctx.request('POST', '/api/auth/forgot-password', { body: { email } })
    const reset = (token: string, password: string) =>
        ctx.request('POST', '/api/auth/reset-password', { body: { token, password } })

    it('responde igual para e-mail cadastrado e não cadastrado; só o cadastrado recebe o link', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })

        const known = expectSuccess<{ message: string }>(await forgot('cliente@teste.com'), 200)
        const unknown = expectSuccess<{ message: string }>(await forgot('ninguem@teste.com'), 200)

        assert.equal(known.message, unknown.message)
        assert.equal(ctx.mail.sent.length, 1)
        assert.equal(ctx.mail.sent[0]?.to.email, 'cliente@teste.com')
        assert.match(ctx.mail.sent[0]?.resetUrl ?? '', /^http:\/\/localhost:5173\/reset-password\?token=/)
    })

    it('guarda só o hash do token de recuperação', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })
        await forgot('cliente@teste.com')
        const token = ctx.mail.lastResetToken()

        const stored = [...ctx.repos.passwordResetTokens.tokens.values()]
        assert.equal(stored.length, 1)
        assert.notEqual(stored[0]?.tokenHash, token)
    })

    it('redefine a senha uma única vez e encerra as sessões anteriores', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE, { email: 'cliente@teste.com' })
        await forgot('cliente@teste.com')
        const token = ctx.mail.lastResetToken()

        const res = await reset(token, 'NovaSenha456')
        expectSuccess(res, 200)
        assert.equal(res.cookieCleared, true)

        expectError(await login('cliente@teste.com', TEST_PASSWORD), 401, ErrorCode.INVALID_CREDENTIALS)
        expectSuccess(await login('cliente@teste.com', 'NovaSenha456'), 200)
        // sessões abertas antes da troca deixam de valer
        expectError(await me(session.accessToken), 401, ErrorCode.TOKEN_REVOKED)
        expectError(await refresh(session.refreshToken), 401, ErrorCode.TOKEN_REVOKED)
        // e o link não pode ser usado de novo
        expectError(await reset(token, 'OutraSenha789'), 400, ErrorCode.RESET_TOKEN_USED)
    })

    it('recusa token expirado', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })
        await forgot('cliente@teste.com')

        ctx.clock.advance(30 * MINUTE_MS + 1000)

        expectError(await reset(ctx.mail.lastResetToken(), 'NovaSenha456'), 400, ErrorCode.RESET_TOKEN_EXPIRED)
    })

    it('recusa token inexistente', async () => {
        expectError(await reset(generateOpaqueToken(), 'NovaSenha456'), 400, ErrorCode.RESET_TOKEN_INVALID)
    })

    it('um novo pedido invalida o link anterior', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })
        await forgot('cliente@teste.com')
        const firstToken = ctx.mail.lastResetToken()
        await forgot('cliente@teste.com')

        expectError(await reset(firstToken, 'NovaSenha456'), 400, ErrorCode.RESET_TOKEN_USED)
        expectSuccess(await reset(ctx.mail.lastResetToken(), 'NovaSenha456'), 200)
    })

    it('aplica a política de senha na redefinição', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })
        await forgot('cliente@teste.com')

        const error = expectError(await reset(ctx.mail.lastResetToken(), '123'), 400, ErrorCode.VALIDATION_ERROR)
        assert.ok(error.details?.password)
    })

    it('conta desativada não recebe link', async () => {
        await ctx.seedUser({ email: 'inativo@teste.com', isActive: false })

        expectSuccess(await forgot('inativo@teste.com'), 200)
        assert.equal(ctx.mail.sent.length, 0)
    })

    it('redefinir a senha desbloqueia a conta', async () => {
        await ctx.seedUser({ email: 'cliente@teste.com' })
        for (let attempt = 1; attempt <= 5; attempt++) await login('cliente@teste.com', 'Errada123')
        expectError(await login('cliente@teste.com', TEST_PASSWORD), 429, ErrorCode.ACCOUNT_LOCKED)

        await forgot('cliente@teste.com')
        expectSuccess(await reset(ctx.mail.lastResetToken(), 'NovaSenha456'), 200)

        expectSuccess(await login('cliente@teste.com', 'NovaSenha456'), 200)
    })
})

describe('troca de senha logado: POST /api/auth/change-password', () => {
    const change = (token: string | undefined, body: unknown, target: TestContext = ctx) =>
        target.request('POST', '/api/auth/change-password', { token, body })

    it('troca a senha, abre uma sessão nova neste aparelho e encerra as outras', async () => {
        const here = await ctx.loginAs(UserRole.CLIENTE, { email: 'cliente@teste.com' })
        const elsewhere = await ctx.login('cliente@teste.com')

        const res = await change(here.accessToken, { currentPassword: TEST_PASSWORD, newPassword: 'NovaSenha456' })
        const session = expectSuccess<SessionBody>(res, 200)
        assert.equal(session.user.email, 'cliente@teste.com')
        assert.equal('password' in session.user, false)
        assert.ok(res.refreshCookie, 'deveria definir o cookie da sessão nova')

        // a sessão nova vale; as anteriores, deste e de outros aparelhos, não
        expectSuccess(await me(session.accessToken), 200)
        expectSuccess(await refresh(res.refreshCookie), 200)
        expectError(await me(here.accessToken), 401, ErrorCode.TOKEN_REVOKED)
        expectError(await me(elsewhere.accessToken), 401, ErrorCode.TOKEN_REVOKED)
        expectError(await refresh(elsewhere.refreshToken), 401, ErrorCode.TOKEN_REVOKED)

        expectError(await login('cliente@teste.com', TEST_PASSWORD), 401, ErrorCode.INVALID_CREDENTIALS)
        expectSuccess(await login('cliente@teste.com', 'NovaSenha456'), 200)
    })

    it('invalida o link de recuperação de senha pedido antes', async () => {
        const session = await ctx.loginAs(UserRole.ENTREGADOR, { email: 'entregador@teste.com' })
        await ctx.request('POST', '/api/auth/forgot-password', { body: { email: 'entregador@teste.com' } })
        const token = ctx.mail.lastResetToken()

        const body = { currentPassword: TEST_PASSWORD, newPassword: 'NovaSenha456' }
        expectSuccess(await change(session.accessToken, body), 200)

        const reset = await ctx.request('POST', '/api/auth/reset-password', { body: { token, password: 'Outra789' } })
        expectError(reset, 400, ErrorCode.RESET_TOKEN_USED)
    })

    it('senha atual errada responde 400 no campo, sem mexer na sessão nem bloquear a conta', async () => {
        const session = await ctx.loginAs(UserRole.ADMIN, { email: 'admin@teste.com' })

        for (let attempt = 1; attempt <= 6; attempt++) {
            const error = expectError(
                await change(session.accessToken, { currentPassword: 'Errada123', newPassword: 'NovaSenha456' }),
                400,
                ErrorCode.VALIDATION_ERROR
            )
            assert.equal(error.details?.currentPassword, 'Senha atual incorreta.')
        }

        expectSuccess(await me(session.accessToken), 200)
        expectSuccess(await login('admin@teste.com', TEST_PASSWORD), 200)
    })

    it('valida os campos: obrigatórios, política da nova senha e senha repetida', async () => {
        const { accessToken, record } = await ctx.loginAs(UserRole.CLIENTE)

        const missing = expectError(await change(accessToken, {}), 400, ErrorCode.VALIDATION_ERROR)
        assert.ok(missing.details?.currentPassword)
        assert.ok(missing.details?.newPassword)

        const weak = expectError(
            await change(accessToken, { currentPassword: TEST_PASSWORD, newPassword: 'semnumeros' }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(weak.details?.newPassword, 'A senha deve conter letras e números.')

        const same = expectError(
            await change(accessToken, { currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(same.details?.newPassword, 'A nova senha deve ser diferente da atual.')

        // campos fora da lista (como trocar o e-mail junto) são recusados
        const extra = await change(accessToken, {
            currentPassword: TEST_PASSWORD,
            newPassword: 'NovaSenha456',
            email: 'outro@teste.com',
        })
        expectError(extra, 400, ErrorCode.VALIDATION_ERROR)
        // nada mudou: nem o e-mail nem a senha
        expectError(await login('outro@teste.com', 'NovaSenha456'), 401, ErrorCode.INVALID_CREDENTIALS)
        expectSuccess(await login(record.email, TEST_PASSWORD), 200)
    })

    it('exige login', async () => {
        const res = await change(undefined, { currentPassword: TEST_PASSWORD, newPassword: 'NovaSenha456' })
        expectError(res, 401, ErrorCode.UNAUTHENTICATED)
    })

    it('limita as tentativas erradas por usuário (429), sem afetar outra conta', async () => {
        const limited = await startTestApp({ rateLimit: { passwordResetMax: 2 } })
        try {
            const first = await limited.loginAs(UserRole.CLIENTE)
            const second = await limited.loginAs(UserRole.CLIENTE)
            const wrong = { currentPassword: 'Errada123', newPassword: 'NovaSenha456' }

            for (let attempt = 1; attempt <= 2; attempt++) {
                expectError(await change(first.accessToken, wrong, limited), 400, ErrorCode.VALIDATION_ERROR)
            }
            const right = { currentPassword: TEST_PASSWORD, newPassword: 'NovaSenha456' }
            expectError(await change(first.accessToken, right, limited), 429, ErrorCode.RATE_LIMITED)
            expectSuccess(await change(second.accessToken, right, limited), 200)
        } finally {
            await limited.close()
        }
    })
})

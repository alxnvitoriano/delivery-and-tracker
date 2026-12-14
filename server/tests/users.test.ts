import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import {
    expectError,
    expectSuccess,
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

interface UserPageBody {
    items: UserBody[]
    total: number
    page: number
    limit: number
}

const newPartner = {
    name: 'João Entregador',
    email: 'joao@entregas.com',
    password: 'Entrega123',
    phone: '(33) 98888-7777',
    vehicleType: 'car',
}

// rotas exclusivas de ADMIN, com um corpo válido para cada uma
const adminRoutes = (targetId: string): Array<[string, string, unknown]> => [
    ['GET', '/api/users', undefined],
    ['GET', `/api/users/${targetId}`, undefined],
    ['POST', '/api/users/delivery-partners', newPartner],
    ['PATCH', `/api/users/delivery-partners/${targetId}`, { vehicleType: 'scooter' }],
    ['PATCH', `/api/users/${targetId}/status`, { isActive: false }],
    ['POST', '/api/users/admins', { name: 'Novo Admin', email: 'admin2@teste.com', password: 'Admin1234' }],
]

describe('RBAC: permissões de cada papel', () => {
    it('sem login, as rotas de usuários respondem 401', async () => {
        const target = await ctx.seedUser({ role: UserRole.ENTREGADOR })
        for (const [method, path, body] of adminRoutes(target.id)) {
            expectError(await ctx.request(method, path, { body }), 401, ErrorCode.UNAUTHENTICATED)
        }
        expectError(await ctx.request('PATCH', '/api/users/me', { body: { name: 'X' } }), 401, ErrorCode.UNAUTHENTICATED)
    })

    it('CLIENTE não acessa nenhuma rota administrativa', async () => {
        const { accessToken } = await ctx.loginAs(UserRole.CLIENTE)
        const target = await ctx.seedUser({ role: UserRole.ENTREGADOR })

        for (const [method, path, body] of adminRoutes(target.id)) {
            expectError(await ctx.request(method, path, { body, token: accessToken }), 403, ErrorCode.FORBIDDEN)
        }
        // nada foi alterado
        assert.equal((await ctx.repos.users.findById(target.id))?.isActive, true)
        assert.equal(await ctx.repos.users.findByEmail(newPartner.email), null)
    })

    it('ENTREGADOR não acessa nenhuma rota administrativa', async () => {
        const { accessToken } = await ctx.loginAs(UserRole.ENTREGADOR)
        const target = await ctx.seedUser({ role: UserRole.ENTREGADOR })

        for (const [method, path, body] of adminRoutes(target.id)) {
            expectError(await ctx.request(method, path, { body, token: accessToken }), 403, ErrorCode.FORBIDDEN)
        }
    })

    it('ADMIN lista usuários com filtro por papel e paginação, sem dados sensíveis', async () => {
        const { accessToken } = await ctx.loginAs(UserRole.ADMIN)
        await ctx.seedUser({ role: UserRole.CLIENTE })
        await ctx.seedUser({ role: UserRole.CLIENTE })
        await ctx.seedUser({ role: UserRole.ENTREGADOR })

        const page = expectSuccess<UserPageBody>(
            await ctx.request('GET', '/api/users?role=CLIENTE&limit=1', { token: accessToken }),
            200
        )
        assert.equal(page.total, 2)
        assert.equal(page.items.length, 1)
        assert.equal(page.page, 1)
        assert.equal(page.limit, 1)
        assert.equal(page.items[0]?.role, UserRole.CLIENTE)
        assert.ok(!JSON.stringify(page).includes('password'))
    })

    it('recusa filtros inválidos na listagem', async () => {
        const { accessToken } = await ctx.loginAs(UserRole.ADMIN)

        const error = expectError(
            await ctx.request('GET', '/api/users?role=SUPERADMIN&limit=500', { token: accessToken }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.ok(error.details?.role)
        assert.ok(error.details?.limit)
    })

    it('só o ENTREGADOR altera a própria disponibilidade', async () => {
        const client = await ctx.loginAs(UserRole.CLIENTE)
        const partner = await ctx.loginAs(UserRole.ENTREGADOR)
        const body = { isAvailable: true }

        expectError(
            await ctx.request('PATCH', '/api/users/me/availability', { body, token: client.accessToken }),
            403,
            ErrorCode.FORBIDDEN
        )
        const { user } = expectSuccess<{ user: UserBody }>(
            await ctx.request('PATCH', '/api/users/me/availability', { body, token: partner.accessToken }),
            200
        )
        assert.equal(user.deliveryPartner?.isAvailable, true)
    })

    it('a permissão usa o papel atual do banco, não o gravado no token', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        // o papel muda no banco depois de o token ter sido emitido
        ctx.repos.users.forceRoleForTest(admin.record.id, UserRole.CLIENTE)

        expectError(await ctx.request('GET', '/api/users', { token: admin.accessToken }), 403, ErrorCode.FORBIDDEN)
    })
})

describe('cadastro de entregadores pelo ADMIN', () => {
    it('ADMIN cadastra o entregador, que já consegue entrar com o papel certo', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)

        const { user } = expectSuccess<{ user: UserBody }>(
            await ctx.request('POST', '/api/users/delivery-partners', { body: newPartner, token: admin.accessToken }),
            201
        )
        assert.equal(user.role, UserRole.ENTREGADOR)
        assert.equal(user.isActive, true)
        assert.deepEqual(
            { vehicleType: user.deliveryPartner?.vehicleType, isAvailable: user.deliveryPartner?.isAvailable },
            { vehicleType: 'car', isAvailable: false }
        )

        const partner = await ctx.login(newPartner.email, newPartner.password)
        assert.equal(partner.user.role, UserRole.ENTREGADOR)
    })

    it('valida os dados do entregador', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)

        const error = expectError(
            await ctx.request('POST', '/api/users/delivery-partners', {
                body: { ...newPartner, phone: undefined, vehicleType: 'aviao' },
                token: admin.accessToken,
            }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(error.details?.phone, 'Campo obrigatório.')
        assert.match(error.details?.vehicleType ?? '', /bike, scooter, car/)
    })

    it('recusa e-mail já cadastrado', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        await ctx.seedUser({ email: newPartner.email })

        expectError(
            await ctx.request('POST', '/api/users/delivery-partners', { body: newPartner, token: admin.accessToken }),
            409,
            ErrorCode.EMAIL_ALREADY_REGISTERED
        )
    })

    it('ADMIN edita o entregador; usuário de outro papel responde 404', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        const partner = await ctx.seedUser({ role: UserRole.ENTREGADOR })
        const client = await ctx.seedUser({ role: UserRole.CLIENTE })

        const { user } = expectSuccess<{ user: UserBody }>(
            await ctx.request('PATCH', `/api/users/delivery-partners/${partner.id}`, {
                body: { name: 'Nome Novo', vehicleType: 'scooter' },
                token: admin.accessToken,
            }),
            200
        )
        assert.equal(user.name, 'Nome Novo')
        assert.equal(user.deliveryPartner?.vehicleType, 'scooter')

        expectError(
            await ctx.request('PATCH', `/api/users/delivery-partners/${client.id}`, {
                body: { vehicleType: 'scooter' },
                token: admin.accessToken,
            }),
            404,
            ErrorCode.NOT_FOUND
        )
    })

    it('a edição não aceita trocar papel nem e-mail do entregador', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        const partner = await ctx.seedUser({ role: UserRole.ENTREGADOR })

        const error = expectError(
            await ctx.request('PATCH', `/api/users/delivery-partners/${partner.id}`, {
                body: { role: UserRole.ADMIN, email: 'novo@teste.com' },
                token: admin.accessToken,
            }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(error.details?.role, 'Campo não permitido.')
        assert.equal(error.details?.email, 'Campo não permitido.')
    })
})

describe('criação restrita de administradores', () => {
    it('ADMIN cria outro ADMIN, que consegue entrar', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        const body = { name: 'Segundo Admin', email: 'admin2@teste.com', password: 'Admin1234' }

        const { user } = expectSuccess<{ user: UserBody }>(
            await ctx.request('POST', '/api/users/admins', { body, token: admin.accessToken }),
            201
        )
        assert.equal(user.role, UserRole.ADMIN)
        expectSuccess<SessionBody>(
            await ctx.request('POST', '/api/auth/login', { body: { email: body.email, password: body.password } }),
            200
        )
    })
})

describe('perfil do próprio usuário: PATCH /api/users/me', () => {
    it('atualiza nome, telefone e avatar', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)

        const { user } = expectSuccess<{ user: UserBody }>(
            await ctx.request('PATCH', '/api/users/me', {
                body: { name: 'Nome Atualizado', phone: '+55 33 91234-5678', avatar: 'https://exemplo.com/foto.png' },
                token: session.accessToken,
            }),
            200
        )
        assert.equal(user.id, session.record.id)
        assert.equal(user.name, 'Nome Atualizado')
        assert.equal(user.phone, '+55 33 91234-5678')
        assert.equal(user.avatar, 'https://exemplo.com/foto.png')
    })

    it('não permite trocar papel, e-mail, status ou senha pelo perfil', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)

        for (const body of [
            { role: UserRole.ADMIN },
            { email: 'novo@teste.com' },
            { isActive: false },
            { password: 'NovaSenha123' },
        ]) {
            const error = expectError(
                await ctx.request('PATCH', '/api/users/me', { body, token: session.accessToken }),
                400,
                ErrorCode.VALIDATION_ERROR
            )
            assert.equal(error.details?.[Object.keys(body)[0] ?? ''], 'Campo não permitido.')
        }

        const { user } = expectSuccess<{ user: UserBody }>(
            await ctx.request('GET', '/api/auth/me', { token: session.accessToken }),
            200
        )
        assert.equal(user.role, UserRole.CLIENTE)
        assert.equal(user.email, session.record.email)
    })

    it('exige ao menos um campo e valida o avatar', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)

        expectError(
            await ctx.request('PATCH', '/api/users/me', { body: {}, token: session.accessToken }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        const error = expectError(
            await ctx.request('PATCH', '/api/users/me', {
                body: { avatar: 'javascript:alert(1)' },
                token: session.accessToken,
            }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.ok(error.details?.avatar)
    })
})

describe('ativação e desativação de usuários', () => {
    it('ao desativar, token atual, refresh e login param; ao reativar, o acesso volta', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        const client = await ctx.loginAs(UserRole.CLIENTE)
        const setStatus = (isActive: boolean) =>
            ctx.request('PATCH', `/api/users/${client.record.id}/status`, {
                body: { isActive },
                token: admin.accessToken,
            })

        const { user } = expectSuccess<{ user: UserBody }>(await setStatus(false), 200)
        assert.equal(user.isActive, false)

        expectError(await ctx.request('GET', '/api/auth/me', { token: client.accessToken }), 403, ErrorCode.USER_INACTIVE)
        expectError(
            await ctx.request('POST', '/api/auth/refresh', { refreshToken: client.refreshToken }),
            401,
            ErrorCode.TOKEN_REVOKED
        )
        expectError(
            await ctx.request('POST', '/api/auth/login', { body: { email: client.record.email, password: TEST_PASSWORD } }),
            403,
            ErrorCode.USER_INACTIVE
        )

        expectSuccess(await setStatus(true), 200)
        expectSuccess(
            await ctx.request('POST', '/api/auth/login', { body: { email: client.record.email, password: TEST_PASSWORD } }),
            200
        )
    })

    it('ADMIN não pode desativar a própria conta', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)

        expectError(
            await ctx.request('PATCH', `/api/users/${admin.record.id}/status`, {
                body: { isActive: false },
                token: admin.accessToken,
            }),
            400,
            ErrorCode.INVALID_OPERATION
        )
    })

    it('usuário inexistente ou id malformado responde 404', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)

        for (const id of ['00000000-0000-4000-8000-000000000000', 'nao-e-um-id']) {
            expectError(
                await ctx.request('PATCH', `/api/users/${id}/status`, {
                    body: { isActive: false },
                    token: admin.accessToken,
                }),
                404,
                ErrorCode.NOT_FOUND
            )
        }
    })
})

describe('erros gerais', () => {
    it('rota inexistente responde 404 no formato padrão', async () => {
        expectError(await ctx.request('GET', '/api/nao-existe'), 404, ErrorCode.NOT_FOUND)
    })

    it('JSON malformado responde 400', async () => {
        expectError(
            await ctx.request('POST', '/api/auth/login', { rawBody: '{"email": ' }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
    })

    it('corpo que não é objeto responde 400', async () => {
        const error = expectError(
            await ctx.request('POST', '/api/auth/login', { body: ['email', 'senha'] }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.ok(error.details?.body)
    })
})

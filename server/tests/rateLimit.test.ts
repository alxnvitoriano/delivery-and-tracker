import assert from 'node:assert/strict'
import { describe, it, mock } from 'node:test'
import { ErrorCode } from '../src/errors/AppError.js'
import type { RateLimitHit } from '../src/repositories/RateLimitRepository.js'
import { InMemoryRateLimitRepository } from './support/inMemoryRepositories.js'
import { expectError, MINUTE_MS, startTestApp, type TestContext } from './support/testApp.js'

const wrongLogin = (ctx: TestContext, email = 'alvo@teste.com') =>
    ctx.request('POST', '/api/auth/login', { body: { email, password: 'Errada123' } })

const withApps = async (count: number, options: Parameters<typeof startTestApp>[0], run: (apps: TestContext[]) => Promise<void>) => {
    const apps: TestContext[] = []
    try {
        for (let i = 0; i < count; i++) apps.push(await startTestApp(options))
        await run(apps)
    } finally {
        await Promise.all(apps.map((app) => app.close()))
    }
}

describe('limites de requisições no banco', () => {
    it('duas instâncias da API somam as mesmas tentativas (como no Vercel)', async () => {
        const shared = new InMemoryRateLimitRepository()
        await withApps(2, { rateLimit: { loginMax: 3 }, rateLimits: shared }, async ([first, second]) => {
            assert.ok(first && second)
            expectError(await wrongLogin(first, 'alvo1@teste.com'), 401, ErrorCode.INVALID_CREDENTIALS)
            expectError(await wrongLogin(second, 'alvo2@teste.com'), 401, ErrorCode.INVALID_CREDENTIALS)
            expectError(await wrongLogin(first, 'alvo3@teste.com'), 401, ErrorCode.INVALID_CREDENTIALS)

            // a 4ª tentativa barra nas duas, não importa qual recebeu as anteriores
            expectError(await wrongLogin(second, 'alvo4@teste.com'), 429, ErrorCode.RATE_LIMITED)
            expectError(await wrongLogin(first, 'alvo5@teste.com'), 429, ErrorCode.RATE_LIMITED)
        })
    })

    it('guarda só o hash do IP, separado por limitador', async () => {
        const shared = new InMemoryRateLimitRepository()
        await withApps(1, { rateLimits: shared }, async ([ctx]) => {
            assert.ok(ctx)
            await wrongLogin(ctx)
            await ctx.request('POST', '/api/auth/forgot-password', { body: { email: 'alvo@teste.com' } })

            const keys = [...shared.counters.keys()].sort()
            assert.equal(keys.length, 2)
            assert.match(keys[0] ?? '', /^login:[0-9a-f]{64}$/)
            assert.match(keys[1] ?? '', /^password-reset:[0-9a-f]{64}$/)
            assert.ok(keys.every((key) => !key.includes('127.0.0.1')))
        })
    })

    // o store usa o relógio do sistema (o mesmo do express-rate-limit): o tempo avança pelo mock do Date
    it('a janela recomeça quando o tempo passa', async (t) => {
        t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
        await withApps(1, { rateLimit: { loginMax: 2 } }, async ([ctx]) => {
            assert.ok(ctx)
            await wrongLogin(ctx, 'alvo1@teste.com')
            await wrongLogin(ctx, 'alvo2@teste.com')
            expectError(await wrongLogin(ctx, 'alvo3@teste.com'), 429, ErrorCode.RATE_LIMITED)

            t.mock.timers.tick(15 * MINUTE_MS)
            expectError(await wrongLogin(ctx, 'alvo4@teste.com'), 401, ErrorCode.INVALID_CREDENTIALS)
        })
    })

    it('login que dá certo não conta para o limite', async () => {
        await withApps(1, { rateLimit: { loginMax: 2 } }, async ([ctx]) => {
            assert.ok(ctx)
            const user = await ctx.seedUser({ email: 'cliente@teste.com' })
            expectError(await wrongLogin(ctx, 'alvo1@teste.com'), 401, ErrorCode.INVALID_CREDENTIALS)
            for (let i = 0; i < 3; i++) await ctx.login(user.email)
            expectError(await wrongLogin(ctx, 'alvo2@teste.com'), 401, ErrorCode.INVALID_CREDENTIALS)

            expectError(await wrongLogin(ctx, 'alvo3@teste.com'), 429, ErrorCode.RATE_LIMITED)
        })
    })

    it('as contagens vencidas saem da tabela', async (t) => {
        t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
        const shared = new InMemoryRateLimitRepository()
        await withApps(1, { rateLimits: shared }, async ([ctx]) => {
            assert.ok(ctx)
            await ctx.request('POST', '/api/auth/forgot-password', { body: { email: 'alvo@teste.com' } })
            assert.ok([...shared.counters.keys()].some((key) => key.startsWith('password-reset:')))

            // passou a janela (15 min) e o intervalo da limpeza (10 min)
            t.mock.timers.tick(16 * MINUTE_MS)
            await wrongLogin(ctx)

            const keys = [...shared.counters.keys()]
            assert.ok(!keys.some((key) => key.startsWith('password-reset:')))
            assert.ok(keys.some((key) => key.startsWith('login:')))
        })
    })

    it('se o banco falhar na contagem, o pedido não passa sem limite', async () => {
        class FailingRateLimits extends InMemoryRateLimitRepository {
            override async increment(): Promise<RateLimitHit> {
                throw new Error('banco fora do ar')
            }
        }
        const silenced = mock.method(console, 'error', () => {})
        try {
            await withApps(1, { rateLimits: new FailingRateLimits() }, async ([ctx]) => {
                assert.ok(ctx)
                expectError(await wrongLogin(ctx), 500, ErrorCode.INTERNAL_ERROR)
            })
        } finally {
            silenced.mock.restore()
        }
    })
})

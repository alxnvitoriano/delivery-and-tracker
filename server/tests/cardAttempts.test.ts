import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AppError, ErrorCode, Errors } from '../src/errors/AppError.js'
import { CardAttemptLimiter } from '../src/services/CardAttemptLimiter.js'
import { InMemoryRateLimitRepository } from './support/inMemoryRepositories.js'

const HOUR_MS = 60 * 60 * 1000
const ANA = { userId: 'ana', ip: '10.0.0.1' }

function setup({ maxPerUser = 2, maxPerIp = 100 } = {}, counters = new InMemoryRateLimitRepository()) {
    let now = Date.UTC(2026, 11, 29)
    const logged: string[] = []
    const limiter = new CardAttemptLimiter({
        counters,
        maxPerUser,
        maxPerIp,
        clock: () => new Date(now),
        log: (message) => logged.push(message),
    })
    return { limiter, counters, logged, advance: (ms: number) => (now += ms) }
}

const refused = async (): Promise<never> => {
    throw Errors.paymentRejected('Cartão recusado.', 'pedido')
}
const approved = async () => 'pago'
const codeOf = (attempt: Promise<unknown>) =>
    attempt.then(
        () => 'ok',
        (error: unknown) => (error instanceof AppError ? error.code : 'outro erro')
    )

describe('CardAttemptLimiter', () => {
    it('tentativas ao mesmo tempo não passam do limite', async () => {
        const { limiter } = setup()
        const codes = await Promise.all(Array.from({ length: 6 }, () => codeOf(limiter.run(ANA, refused))))
        assert.equal(codes.filter((code) => code === ErrorCode.PAYMENT_REJECTED).length, 2)
        assert.equal(codes.filter((code) => code === ErrorCode.CARD_ATTEMPTS_EXCEEDED).length, 4)
    })

    it('duas instâncias da API somam as recusas (como no Vercel)', async () => {
        const first = setup()
        const second = setup({}, first.counters)
        assert.equal(await codeOf(first.limiter.run(ANA, refused)), ErrorCode.PAYMENT_REJECTED)
        assert.equal(await codeOf(second.limiter.run(ANA, refused)), ErrorCode.PAYMENT_REJECTED)
        assert.equal(await codeOf(first.limiter.run(ANA, approved)), ErrorCode.CARD_ATTEMPTS_EXCEEDED)
    })

    it('libera depois de 1 hora', async () => {
        const { limiter, advance } = setup()
        for (let i = 0; i < 3; i++) await codeOf(limiter.run(ANA, refused))
        assert.equal(await codeOf(limiter.run(ANA, approved)), ErrorCode.CARD_ATTEMPTS_EXCEEDED)
        advance(HOUR_MS)
        assert.equal(await codeOf(limiter.run(ANA, approved)), 'ok')
    })

    it('só a recusa conta: aprovado, erro do Mercado Pago e pedido inválido não', async () => {
        const { limiter } = setup()
        const unavailable = async () => Promise.reject(Errors.paymentUnavailable())
        const invalid = async () => Promise.reject(Errors.validation({ addressId: 'Endereço não encontrado.' }))
        for (let i = 0; i < 3; i++) {
            assert.equal(await codeOf(limiter.run(ANA, approved)), 'ok')
            assert.equal(await codeOf(limiter.run(ANA, unavailable)), ErrorCode.PAYMENT_UNAVAILABLE)
            assert.equal(await codeOf(limiter.run(ANA, invalid)), ErrorCode.VALIDATION_ERROR)
        }
        assert.equal(await codeOf(limiter.run(ANA, refused)), ErrorCode.PAYMENT_REJECTED)
    })

    it('o cliente bloqueado não gasta as tentativas dos vizinhos de IP', async () => {
        const { limiter } = setup({ maxPerUser: 1, maxPerIp: 3 })
        for (let i = 0; i < 10; i++) await codeOf(limiter.run(ANA, refused))
        assert.equal(await codeOf(limiter.run({ userId: 'bia', ip: ANA.ip }, refused)), ErrorCode.PAYMENT_REJECTED)
        assert.equal(await codeOf(limiter.run({ userId: 'caio', ip: ANA.ip }, approved)), 'ok')
    })

    it('guarda só o hash do cliente e do IP', async () => {
        const { limiter, counters } = setup()
        await codeOf(limiter.run(ANA, refused))
        const keys = [...counters.counters.keys()].sort()
        assert.equal(keys.length, 2)
        assert.match(keys[0] ?? '', /^card-ip:[0-9a-f]{64}$/)
        assert.match(keys[1] ?? '', /^card-user:[0-9a-f]{64}$/)
    })

    it('falha ao desfazer a contagem não vira erro num pedido pago', async () => {
        class NoDecrement extends InMemoryRateLimitRepository {
            override async decrement(): Promise<void> {
                throw new Error('banco fora do ar')
            }
        }
        const { limiter, logged } = setup({}, new NoDecrement())
        assert.equal(await limiter.run(ANA, approved), 'pago')
        assert.equal(logged.length, 1)
    })
})

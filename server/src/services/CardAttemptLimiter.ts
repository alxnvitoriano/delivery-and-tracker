import { AppError, ErrorCode, Errors } from '../errors/AppError.js'
import type { RateLimitRepository } from '../repositories/RateLimitRepository.js'
import { systemClock, type Clock } from '../utils/clock.js'
import { counterKey } from '../utils/counterKey.js'

const HOUR_MS = 60 * 60 * 1000

export interface CardPayer {
    userId: string
    ip: string
}

interface CardAttemptLimiterDeps {
    counters: RateLimitRepository
    // recusas por hora
    maxPerUser: number
    maxPerIp: number
    // o relógio do sistema, como nos outros limites que usam a mesma tabela
    clock?: Clock
    log?: (message: string, error: unknown) => void
}

// Cartões recusados, por cliente e por IP. Segura quem usa a loja para descobrir
// quais cartões roubados funcionam: as tentativas em série caem na conta do Mercado
// Pago da loja, que pode ser bloqueada por isso.
export class CardAttemptLimiter {
    private readonly clock: Clock
    private readonly log: (message: string, error: unknown) => void

    constructor(private readonly deps: CardAttemptLimiterDeps) {
        this.clock = deps.clock ?? systemClock
        this.log = deps.log ?? console.error
    }

    // Roda o pagamento se ainda houver tentativas. A contagem vem antes e é desfeita se
    // o cartão não foi recusado: contar só depois deixaria passar várias tentativas
    // feitas ao mesmo tempo.
    async run<T>({ userId, ip }: CardPayer, pay: () => Promise<T>): Promise<T> {
        const { maxPerUser, maxPerIp } = this.deps
        const counted: string[] = []
        const count = async (key: string, max: number) => {
            const { hits } = await this.deps.counters.increment(key, this.clock(), HOUR_MS)
            counted.push(key)
            if (hits > max) throw Errors.cardAttemptsExceeded()
        }
        try {
            await count(counterKey('card-user', userId), maxPerUser)
            await count(counterKey('card-ip', ip), maxPerIp)
            const result = await pay()
            await this.release(counted)
            return result
        } catch (error) {
            const refused = error instanceof AppError && error.code === ErrorCode.PAYMENT_REJECTED
            if (!refused) await this.release(counted)
            throw error
        }
    }

    // nunca lança: uma falha aqui não pode virar erro num pedido que já foi pago
    private async release(keys: string[]): Promise<void> {
        try {
            await Promise.all(keys.map((key) => this.deps.counters.decrement(key, this.clock())))
        } catch (error) {
            this.log('[rate-limit] Falha ao desfazer a contagem do cartão', error)
        }
    }
}

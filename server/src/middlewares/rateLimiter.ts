import { rateLimit, type IncrementResponse, type Options, type RateLimitRequestHandler, type Store } from 'express-rate-limit'
import type { RateLimitConfig } from '../config/env.js'
import { Errors } from '../errors/AppError.js'
import type { RateLimitRepository } from '../repositories/RateLimitRepository.js'
import { systemClock, type Clock } from '../utils/clock.js'
import { counterKey } from '../utils/counterKey.js'
import { getAuthUser } from './authenticate.js'

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
// as contagens vencidas saem do banco no máximo uma vez a cada 10 minutos por instância
const SWEEP_INTERVAL_MS = 10 * MINUTE_MS

// Um store por limitador, todos sobre a mesma tabela (o nome separa as contagens)
export type RateLimitStores = (name: string) => Store

// Contagens no banco, compartilhadas entre as instâncias da API: no Vercel cada
// instância tem a sua memória, e o MemoryStore deixaria cada uma com a sua conta.
// O IP ou o usuário só é guardado como SHA-256.
// O relógio é o do sistema: o express-rate-limit compara o fim da janela com
// Date.now() (para descontar o pedido que deu certo e montar o RateLimit-Reset).
export function createSharedRateLimitStores(
    counters: RateLimitRepository,
    clock: Clock = systemClock,
    log: (message: string, error: unknown) => void = console.error
): RateLimitStores {
    let nextSweepAt = 0
    const sweep = async (now: Date) => {
        if (now.getTime() < nextSweepAt) return
        nextSweepAt = now.getTime() + SWEEP_INTERVAL_MS
        try {
            await counters.deleteExpired(now)
        } catch (error) {
            log('[rate-limit] Falha ao apagar as contagens vencidas', error)
        }
    }
    return (name) => new SharedRateLimitStore(name, counters, clock, sweep)
}

class SharedRateLimitStore implements Store {
    readonly localKeys = false
    private windowMs = MINUTE_MS

    constructor(
        readonly prefix: string,
        private readonly counters: RateLimitRepository,
        private readonly clock: Clock,
        private readonly sweep: (now: Date) => Promise<void>
    ) {}

    init(options: Options) {
        this.windowMs = options.windowMs
    }

    async increment(key: string): Promise<IncrementResponse> {
        const now = this.clock()
        const [, { hits, resetAt }] = await Promise.all([
            this.sweep(now),
            this.counters.increment(this.keyFor(key), now, this.windowMs),
        ])
        return { totalHits: hits, resetTime: resetAt }
    }

    async decrement(key: string) {
        await this.counters.decrement(this.keyFor(key), this.clock())
    }

    async resetKey(key: string) {
        await this.counters.reset(this.keyFor(key))
    }

    private keyFor(key: string) {
        return counterKey(this.prefix, key)
    }
}

// Envio da posição pelo entregador: limite por usuário (a rota exige login), por
// minuto. O app envia a cada 15 segundos; o limite segura um app com defeito.
export const createLocationRateLimiter = (perMinute: number, stores: RateLimitStores): RateLimitRequestHandler =>
    perUser(perMinute, MINUTE_MS, stores('location'))

// Busca de CEP e de endereço: por usuário (a rota exige login), por minuto. A busca
// do formulário espera a pessoa parar de digitar; o limite segura um abuso.
export const createGeoRateLimiter = (perMinute: number, stores: RateLimitStores): RateLimitRequestHandler =>
    perUser(perMinute, MINUTE_MS, stores('geo'))

// Envio de fotos: por usuário (a rota exige login), por hora. Dá para cadastrar um
// cardápio inteiro de uma vez; o limite segura quem tentar encher o armazenamento.
export const createImageRateLimiter = (perHour: number, stores: RateLimitStores): RateLimitRequestHandler =>
    perUser(perHour, HOUR_MS, stores('image'))

// Pedidos: por cliente (a rota exige login). Ninguém faz tantos pedidos em poucos
// minutos; o limite segura um robô de encher a loja de pedidos ou de abrir cobranças
// sem parar. Os cartões recusados têm um limite próprio (CardAttemptLimiter).
export const createOrderRateLimiter = (config: RateLimitConfig, stores: RateLimitStores): RateLimitRequestHandler =>
    perUser(
        config.ordersMax,
        config.windowMs,
        stores('order'),
        'Muitos pedidos em pouco tempo. Espere alguns minutos e tente de novo.'
    )

const perUser = (limit: number, windowMs: number, store: Store, message?: string): RateLimitRequestHandler =>
    rateLimit({
        windowMs,
        limit,
        store,
        keyGenerator: (req) => getAuthUser(req).id,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        handler: (_req, _res, next) => next(Errors.rateLimited(message)),
    })

export interface AuthRateLimiters {
    login: RateLimitRequestHandler
    register: RateLimitRequestHandler
    passwordReset: RateLimitRequestHandler
    session: RateLimitRequestHandler
    // por usuário: a rota exige login; só as tentativas que falharam contam
    passwordChange: RateLimitRequestHandler
}

// Limites por IP nas rotas de autenticação, contados no banco (ver createSharedRateLimitStores)
export const createAuthRateLimiters = (config: RateLimitConfig, stores: RateLimitStores): AuthRateLimiters => {
    const build = (name: string, limit: number, skipSuccessfulRequests = false) =>
        rateLimit({
            windowMs: config.windowMs,
            limit,
            store: stores(name),
            skipSuccessfulRequests,
            standardHeaders: 'draft-8',
            legacyHeaders: false,
            handler: (_req, _res, next) => next(Errors.rateLimited()),
        })

    return {
        // só tentativas que falharam contam para o limite de login
        login: build('login', config.loginMax, true),
        register: build('register', config.registerMax),
        passwordReset: build('password-reset', config.passwordResetMax),
        session: build('session', config.sessionMax),
        // usa o mesmo teto da recuperação de senha, mas contado por usuário
        passwordChange: rateLimit({
            windowMs: config.windowMs,
            limit: config.passwordResetMax,
            store: stores('password-change'),
            skipSuccessfulRequests: true,
            keyGenerator: (req) => getAuthUser(req).id,
            standardHeaders: 'draft-8',
            legacyHeaders: false,
            handler: (_req, _res, next) => next(Errors.rateLimited()),
        }),
    }
}

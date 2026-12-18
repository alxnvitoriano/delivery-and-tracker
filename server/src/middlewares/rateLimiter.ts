import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit'
import type { RateLimitConfig } from '../config/env.js'
import { Errors } from '../errors/AppError.js'
import { getAuthUser } from './authenticate.js'

const MINUTE_MS = 60 * 1000

// Envio da posição pelo entregador: limite por usuário (a rota exige login), por
// minuto. O app envia a cada 15 segundos; o limite segura um app com defeito.
export const createLocationRateLimiter = (perMinute: number): RateLimitRequestHandler => perUserPerMinute(perMinute)

// Busca de CEP e de endereço: por usuário (a rota exige login), por minuto. A busca
// do formulário espera a pessoa parar de digitar; o limite segura um abuso.
export const createGeoRateLimiter = (perMinute: number): RateLimitRequestHandler => perUserPerMinute(perMinute)

const perUserPerMinute = (perMinute: number): RateLimitRequestHandler =>
    rateLimit({
        windowMs: MINUTE_MS,
        limit: perMinute,
        keyGenerator: (req) => getAuthUser(req).id,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        handler: (_req, _res, next) => next(Errors.rateLimited()),
    })

export interface AuthRateLimiters {
    login: RateLimitRequestHandler
    register: RateLimitRequestHandler
    passwordReset: RateLimitRequestHandler
    session: RateLimitRequestHandler
    // por usuário: a rota exige login; só as tentativas que falharam contam
    passwordChange: RateLimitRequestHandler
}

// Limites por IP nas rotas de autenticação. O armazenamento é em memória:
// com mais de uma instância da API, trocar por um store compartilhado (ex.: Redis).
export const createAuthRateLimiters = (config: RateLimitConfig): AuthRateLimiters => {
    const build = (limit: number, skipSuccessfulRequests = false) =>
        rateLimit({
            windowMs: config.windowMs,
            limit,
            skipSuccessfulRequests,
            standardHeaders: 'draft-8',
            legacyHeaders: false,
            handler: (_req, _res, next) => next(Errors.rateLimited()),
        })

    return {
        // só tentativas que falharam contam para o limite de login
        login: build(config.loginMax, true),
        register: build(config.registerMax),
        passwordReset: build(config.passwordResetMax),
        session: build(config.sessionMax),
        // usa o mesmo teto da recuperação de senha, mas contado por usuário
        passwordChange: rateLimit({
            windowMs: config.windowMs,
            limit: config.passwordResetMax,
            skipSuccessfulRequests: true,
            keyGenerator: (req) => getAuthUser(req).id,
            standardHeaders: 'draft-8',
            legacyHeaders: false,
            handler: (_req, _res, next) => next(Errors.rateLimited()),
        }),
    }
}

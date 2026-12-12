import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit'
import type { RateLimitConfig } from '../config/env.js'
import { Errors } from '../errors/AppError.js'

export interface AuthRateLimiters {
    login: RateLimitRequestHandler
    register: RateLimitRequestHandler
    passwordReset: RateLimitRequestHandler
    session: RateLimitRequestHandler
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
    }
}

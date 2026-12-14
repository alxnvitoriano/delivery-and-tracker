import jwt from 'jsonwebtoken'
import type { AuthConfig } from '../config/env.js'
import { isUserRole, type UserRole } from '../enums/UserRole.js'
import { Errors } from '../errors/AppError.js'
import type { Clock } from '../utils/clock.js'

export interface AccessTokenPayload {
    userId: string
    role: UserRole
    tokenVersion: number
}

const ISSUER = 'mucurifood-api'
const AUDIENCE = 'mucurifood-app'

// Access token JWT de curta duração (HS256). O refresh token é opaco e fica no banco.
export class TokenService {
    constructor(
        private readonly config: AuthConfig,
        private readonly clock: Clock
    ) {}

    get accessTokenTtlSeconds(): number {
        return this.config.accessTokenTtlSeconds
    }

    signAccessToken(user: { id: string; role: UserRole; tokenVersion: number }): string {
        return jwt.sign({ role: user.role, tv: user.tokenVersion, iat: this.nowInSeconds() }, this.config.accessTokenSecret, {
            algorithm: 'HS256',
            expiresIn: this.config.accessTokenTtlSeconds,
            subject: user.id,
            issuer: ISSUER,
            audience: AUDIENCE,
        })
    }

    verifyAccessToken(token: string): AccessTokenPayload {
        let decoded: string | jwt.JwtPayload
        try {
            decoded = jwt.verify(token, this.config.accessTokenSecret, {
                algorithms: ['HS256'], // impede troca de algoritmo (ex.: "none")
                issuer: ISSUER,
                audience: AUDIENCE,
                clockTimestamp: this.nowInSeconds(),
            })
        } catch (error) {
            if (error instanceof jwt.TokenExpiredError) throw Errors.tokenExpired()
            throw Errors.tokenInvalid()
        }

        if (
            typeof decoded === 'string' ||
            typeof decoded.sub !== 'string' ||
            !isUserRole(decoded.role) ||
            typeof decoded.tv !== 'number'
        ) {
            throw Errors.tokenInvalid()
        }
        return { userId: decoded.sub, role: decoded.role, tokenVersion: decoded.tv }
    }

    private nowInSeconds(): number {
        return Math.floor(this.clock().getTime() / 1000)
    }
}

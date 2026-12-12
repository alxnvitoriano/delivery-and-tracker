import type { CookieOptions, Request, Response } from 'express'
import type { CookieConfig } from '../config/env.js'

export const REFRESH_COOKIE_NAME = 'mf_refresh'
// o navegador só envia o cookie para as rotas de autenticação
export const REFRESH_COOKIE_PATH = '/api/auth'

// Refresh token em cookie httpOnly: o JavaScript da página não consegue lê-lo (XSS).
export class RefreshCookie {
    constructor(private readonly config: CookieConfig) {}

    set(res: Response, token: string, expiresAt: Date): void {
        res.cookie(REFRESH_COOKIE_NAME, token, { ...this.options(), expires: expiresAt })
    }

    clear(res: Response): void {
        res.clearCookie(REFRESH_COOKIE_NAME, this.options())
    }

    read(req: Request): string | undefined {
        const cookies: unknown = req.cookies
        if (typeof cookies !== 'object' || cookies === null) return undefined
        const value: unknown = (cookies as Record<string, unknown>)[REFRESH_COOKIE_NAME]
        return typeof value === 'string' && value.length > 0 ? value : undefined
    }

    private options(): CookieOptions {
        return {
            httpOnly: true,
            secure: this.config.secure,
            sameSite: this.config.sameSite,
            path: REFRESH_COOKIE_PATH,
        }
    }
}

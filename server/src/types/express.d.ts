import type { AuthUser } from './auth.js'

declare global {
    namespace Express {
        interface Request {
            // preenchido pelo middleware authenticate
            user?: AuthUser
        }
    }
}

export {}

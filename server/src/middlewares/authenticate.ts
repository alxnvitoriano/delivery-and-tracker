import type { Request, RequestHandler } from 'express'
import { Errors } from '../errors/AppError.js'
import type { UserRepository } from '../repositories/UserRepository.js'
import type { TokenService } from '../services/TokenService.js'
import type { AuthUser } from '../types/auth.js'

interface AuthenticateDeps {
    tokenService: TokenService
    users: UserRepository
}

// Exige "Authorization: Bearer <access token>".
// Além de validar a assinatura e a expiração, confere o usuário no banco a cada
// requisição: conta desativada ou senha trocada derrubam o token na hora,
// e o papel usado na autorização é o atual, não o gravado no token.
export const createAuthenticate =
    ({ tokenService, users }: AuthenticateDeps): RequestHandler =>
    async (req, _res, next) => {
        const header = req.headers.authorization
        if (!header) throw Errors.unauthenticated()

        const [scheme, token, ...rest] = header.split(' ')
        if (scheme !== 'Bearer' || !token || rest.length > 0) throw Errors.tokenInvalid()

        const payload = tokenService.verifyAccessToken(token)
        const user = await users.findById(payload.userId)
        if (!user) throw Errors.tokenInvalid()
        if (!user.isActive) throw Errors.userInactive()
        if (user.tokenVersion !== payload.tokenVersion) throw Errors.tokenRevoked()

        req.user = {
            id: user.id,
            role: user.role,
            storeId: user.storeManager?.storeId ?? user.deliveryPartner?.storeId ?? null,
        }
        next()
    }

// Para rotas públicas que mudam conforme quem pede (ex.: ADMIN vê produtos ocultos).
// Sem o header Authorization segue como visitante; com ele, o token passa pelas
// mesmas checagens de authenticate, e um token vencido dá 401 para o front renovar.
export const optionalAuthentication =
    (authenticate: RequestHandler): RequestHandler =>
    (req, res, next) => {
        if (req.headers.authorization === undefined) {
            next()
            return
        }
        return authenticate(req, res, next)
    }

// Para controllers atrás de authenticate: devolve o usuário autenticado com tipo garantido.
export const getAuthUser = (req: Request): AuthUser => {
    if (!req.user) throw Errors.unauthenticated()
    return req.user
}

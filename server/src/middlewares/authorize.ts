import type { RequestHandler } from 'express'
import type { UserRole } from '../enums/UserRole.js'
import { Errors } from '../errors/AppError.js'

// RBAC: libera a rota só para os papéis informados. Usar sempre depois de authenticate.
// Ex.: router.get('/', authorize(UserRole.ADMIN), controller.list)
export const authorize =
    (...allowedRoles: UserRole[]): RequestHandler =>
    (req, _res, next) => {
        if (!req.user) throw Errors.unauthenticated()
        if (!allowedRoles.includes(req.user.role)) throw Errors.forbidden()
        next()
    }

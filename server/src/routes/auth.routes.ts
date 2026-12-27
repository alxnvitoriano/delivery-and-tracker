import { Router, type RequestHandler } from 'express'
import type { AuthController } from '../controllers/AuthController.js'
import type { AuthRateLimiters } from '../middlewares/rateLimiter.js'

interface AuthRouterDeps {
    controller: AuthController
    authenticate: RequestHandler
    limiters: AuthRateLimiters
}

// Montado em /api/auth
export const createAuthRouter = ({ controller, authenticate, limiters }: AuthRouterDeps): Router => {
    const router = Router()

    router.post('/register', limiters.register, controller.register)
    router.post('/register-store', limiters.register, controller.registerStore)
    router.post('/register-partner', limiters.register, controller.registerPartner)
    router.post('/login', limiters.login, controller.login)
    router.post('/refresh', limiters.session, controller.refresh)
    router.post('/logout', limiters.session, controller.logout)
    router.post('/forgot-password', limiters.passwordReset, controller.forgotPassword)
    router.post('/reset-password', limiters.passwordReset, controller.resetPassword)
    router.get('/me', authenticate, controller.me)
    // authenticate antes do limite, que conta por usuário
    router.post('/change-password', authenticate, limiters.passwordChange, controller.changePassword)
    // LGPD: baixar os dados e excluir a conta (pede a senha: mesmo limite da troca de senha)
    router.get('/my-data', authenticate, controller.myData)
    router.post('/delete-account', authenticate, limiters.passwordChange, controller.deleteAccount)

    return router
}

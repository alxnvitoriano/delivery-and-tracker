import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { AuthService, AuthSession } from '../services/AuthService.js'
import type { RefreshCookie } from '../utils/refreshCookie.js'
import { sendSuccess } from '../utils/response.js'
import { toPublicUser } from '../utils/userMapper.js'
import { validatePartnerSignup } from '../validators/partner.validator.js'
import { validateStoreSignup } from '../validators/store.validator.js'
import {
    validateChangePassword,
    validateDeleteAccount,
    validateForgotPassword,
    validateLogin,
    validateRegister,
    validateResetPassword,
} from '../validators/auth.validator.js'

// Só HTTP: valida a entrada, chama o service e monta a resposta.
// As regras de negócio ficam no AuthService.
export class AuthController {
    constructor(
        private readonly authService: AuthService,
        private readonly refreshCookie: RefreshCookie
    ) {}

    // POST /api/auth/register
    register = async (req: Request, res: Response): Promise<void> => {
        const session = await this.authService.register(validateRegister(req.body))
        this.sendSession(res, 201, session)
    }

    // POST /api/auth/register-store
    registerStore = async (req: Request, res: Response): Promise<void> => {
        const session = await this.authService.registerStore(validateStoreSignup(req.body))
        this.sendSession(res, 201, session)
    }

    // POST /api/auth/register-partner
    registerPartner = async (req: Request, res: Response): Promise<void> => {
        const session = await this.authService.registerPartner(validatePartnerSignup(req.body))
        this.sendSession(res, 201, session)
    }

    // POST /api/auth/login
    login = async (req: Request, res: Response): Promise<void> => {
        const session = await this.authService.login(validateLogin(req.body))
        this.sendSession(res, 200, session)
    }

    // POST /api/auth/refresh (usa o cookie httpOnly)
    refresh = async (req: Request, res: Response): Promise<void> => {
        try {
            const session = await this.authService.refresh(this.refreshCookie.read(req))
            this.sendSession(res, 200, session)
        } catch (error) {
            this.refreshCookie.clear(res)
            throw error
        }
    }

    // POST /api/auth/logout
    logout = async (req: Request, res: Response): Promise<void> => {
        await this.authService.logout(this.refreshCookie.read(req))
        this.refreshCookie.clear(res)
        sendSuccess(res, 200, { message: 'Sessão encerrada.' })
    }

    // GET /api/auth/me
    me = async (req: Request, res: Response): Promise<void> => {
        const user = await this.authService.getCurrentUser(getAuthUser(req).id)
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // POST /api/auth/forgot-password
    forgotPassword = async (req: Request, res: Response): Promise<void> => {
        const { email } = validateForgotPassword(req.body)
        await this.authService.forgotPassword(email)
        sendSuccess(res, 200, {
            message: 'Se o e-mail estiver cadastrado, você receberá as instruções para redefinir a senha.',
        })
    }

    // POST /api/auth/reset-password
    resetPassword = async (req: Request, res: Response): Promise<void> => {
        await this.authService.resetPassword(validateResetPassword(req.body))
        this.refreshCookie.clear(res)
        sendSuccess(res, 200, { message: 'Senha redefinida. Faça login com a nova senha.' })
    }

    // POST /api/auth/change-password (logado): devolve a sessão nova deste aparelho
    changePassword = async (req: Request, res: Response): Promise<void> => {
        const session = await this.authService.changePassword(getAuthUser(req).id, validateChangePassword(req.body))
        this.sendSession(res, 200, session)
    }

    // GET /api/auth/my-data: cópia dos dados pessoais (LGPD)
    myData = async (req: Request, res: Response): Promise<void> => {
        const data = await this.authService.exportData(getAuthUser(req))
        res.setHeader('Cache-Control', 'no-store')
        sendSuccess(res, 200, data)
    }

    // POST /api/auth/delete-account: o cliente exclui a própria conta (LGPD)
    deleteAccount = async (req: Request, res: Response): Promise<void> => {
        await this.authService.deleteAccount(getAuthUser(req).id, validateDeleteAccount(req.body))
        this.refreshCookie.clear(res)
        sendSuccess(res, 200, { message: 'Conta excluída.' })
    }

    private sendSession(res: Response, status: number, session: AuthSession): void {
        this.refreshCookie.set(res, session.refreshToken, session.refreshTokenExpiresAt)
        sendSuccess(res, status, {
            user: toPublicUser(session.user),
            accessToken: session.accessToken,
            tokenType: 'Bearer',
            expiresIn: session.accessTokenExpiresIn,
        })
    }
}

import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { UserService } from '../services/UserService.js'
import { sendSuccess } from '../utils/response.js'
import { toPublicUser } from '../utils/userMapper.js'
import {
    validateAvailability,
    validateCreateAdmin,
    validateCreateDeliveryPartner,
    validateCreateStoreManager,
    validateListUsersQuery,
    validateSetStatus,
    validateUpdateDeliveryPartner,
    validateUpdateProfile,
    validateUserId,
} from '../validators/user.validator.js'

export class UserController {
    constructor(private readonly userService: UserService) {}

    // PATCH /api/users/me (qualquer usuário autenticado, só o próprio perfil)
    updateMe = async (req: Request, res: Response): Promise<void> => {
        const user = await this.userService.updateOwnProfile(getAuthUser(req).id, validateUpdateProfile(req.body))
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // PATCH /api/users/me/availability (ENTREGADOR)
    updateMyAvailability = async (req: Request, res: Response): Promise<void> => {
        const { isAvailable } = validateAvailability(req.body)
        const user = await this.userService.setOwnAvailability(getAuthUser(req).id, isAvailable)
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // GET /api/users?role=&isActive=&storeId=&page=&limit= (ADMIN; LOJISTA só
    // os entregadores da loja dele)
    list = async (req: Request, res: Response): Promise<void> => {
        const result = await this.userService.list(validateListUsersQuery(req.query), getAuthUser(req))
        sendSuccess(res, 200, { ...result, items: result.items.map(toPublicUser) })
    }

    // GET /api/users/:id (ADMIN)
    getById = async (req: Request, res: Response): Promise<void> => {
        const user = await this.userService.getById(validateUserId(req.params.id))
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // POST /api/users/delivery-partners (ADMIN ou LOJISTA, na loja dele)
    createDeliveryPartner = async (req: Request, res: Response): Promise<void> => {
        const input = validateCreateDeliveryPartner(req.body)
        const user = await this.userService.createDeliveryPartner(input, getAuthUser(req))
        sendSuccess(res, 201, { user: toPublicUser(user) })
    }

    // PATCH /api/users/delivery-partners/:id (ADMIN ou LOJISTA da loja do entregador)
    updateDeliveryPartner = async (req: Request, res: Response): Promise<void> => {
        const id = validateUserId(req.params.id)
        const input = validateUpdateDeliveryPartner(req.body)
        const user = await this.userService.updateDeliveryPartner(id, input, getAuthUser(req))
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // POST /api/users/store-managers (ADMIN): login de lojista para uma loja
    createStoreManager = async (req: Request, res: Response): Promise<void> => {
        const user = await this.userService.createStoreManager(validateCreateStoreManager(req.body))
        sendSuccess(res, 201, { user: toPublicUser(user) })
    }

    // PATCH /api/users/:id/status: ADMIN ativa ou desativa qualquer conta, menos a
    // própria; LOJISTA, só os entregadores da loja dele
    setStatus = async (req: Request, res: Response): Promise<void> => {
        const id = validateUserId(req.params.id)
        const { isActive } = validateSetStatus(req.body)
        const user = await this.userService.setActive(getAuthUser(req), id, isActive)
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // POST /api/users/admins (ADMIN)
    createAdmin = async (req: Request, res: Response): Promise<void> => {
        const user = await this.userService.createAdmin(validateCreateAdmin(req.body))
        sendSuccess(res, 201, { user: toPublicUser(user) })
    }
}

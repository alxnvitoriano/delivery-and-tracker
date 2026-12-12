import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { UserService } from '../services/UserService.js'
import { sendSuccess } from '../utils/response.js'
import { toPublicUser } from '../utils/userMapper.js'
import {
    validateAvailability,
    validateCreateAdmin,
    validateCreateDeliveryPartner,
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

    // GET /api/users?role=&isActive=&page=&limit= (ADMIN)
    list = async (req: Request, res: Response): Promise<void> => {
        const result = await this.userService.list(validateListUsersQuery(req.query))
        sendSuccess(res, 200, { ...result, items: result.items.map(toPublicUser) })
    }

    // GET /api/users/:id (ADMIN)
    getById = async (req: Request, res: Response): Promise<void> => {
        const user = await this.userService.getById(validateUserId(req.params.id))
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // POST /api/users/delivery-partners (ADMIN)
    createDeliveryPartner = async (req: Request, res: Response): Promise<void> => {
        const user = await this.userService.createDeliveryPartner(validateCreateDeliveryPartner(req.body))
        sendSuccess(res, 201, { user: toPublicUser(user) })
    }

    // PATCH /api/users/delivery-partners/:id (ADMIN)
    updateDeliveryPartner = async (req: Request, res: Response): Promise<void> => {
        const id = validateUserId(req.params.id)
        const user = await this.userService.updateDeliveryPartner(id, validateUpdateDeliveryPartner(req.body))
        sendSuccess(res, 200, { user: toPublicUser(user) })
    }

    // PATCH /api/users/:id/status (ADMIN): ativar ou desativar qualquer conta, menos a própria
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

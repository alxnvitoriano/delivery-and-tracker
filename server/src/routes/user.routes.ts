import { Router, type RequestHandler } from 'express'
import type { UserController } from '../controllers/UserController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'

interface UserRouterDeps {
    controller: UserController
    authenticate: RequestHandler
}

// Montado em /api/users. Todas as rotas exigem login; a permissão de cada uma
// é declarada aqui, para ficar visível em um só lugar.
export const createUserRouter = ({ controller, authenticate }: UserRouterDeps): Router => {
    const router = Router()
    router.use(authenticate)

    // o próprio usuário (o id vem do token, nunca da URL)
    router.patch('/me', controller.updateMe)
    router.patch('/me/availability', authorize(UserRole.ENTREGADOR), controller.updateMyAvailability)

    // administração
    const adminOnly = authorize(UserRole.ADMIN)
    router.get('/', adminOnly, controller.list)
    router.post('/delivery-partners', adminOnly, controller.createDeliveryPartner)
    router.patch('/delivery-partners/:id', adminOnly, controller.updateDeliveryPartner)
    router.post('/admins', adminOnly, controller.createAdmin)
    router.get('/:id', adminOnly, controller.getById)
    router.patch('/:id/status', adminOnly, controller.setStatus)

    return router
}

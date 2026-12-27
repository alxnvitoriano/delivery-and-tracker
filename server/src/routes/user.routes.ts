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
    router.put('/me/partner-registration', authorize(UserRole.ENTREGADOR), controller.updateMyRegistration)

    // painel da loja: o LOJISTA só alcança os entregadores da loja dele
    // (conferido no UserService); o ADMIN, todas as contas. Ninguém cria entregador
    // por aqui: ele se cadastra em POST /api/auth/register-partner
    const storeStaff = authorize(UserRole.ADMIN, UserRole.LOJISTA)
    router.get('/', storeStaff, controller.list)
    router.patch('/delivery-partners/:id', storeStaff, controller.updateDeliveryPartner)
    router.patch('/delivery-partners/:id/status', storeStaff, controller.decideDeliveryPartner)
    router.patch('/:id/status', storeStaff, controller.setStatus)

    // plataforma
    const adminOnly = authorize(UserRole.ADMIN)
    router.post('/admins', adminOnly, controller.createAdmin)
    router.post('/store-managers', adminOnly, controller.createStoreManager)
    router.get('/:id', adminOnly, controller.getById)

    return router
}

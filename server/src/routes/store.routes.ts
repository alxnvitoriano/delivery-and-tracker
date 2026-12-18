import { Router, type RequestHandler } from 'express'
import type { StoreController } from '../controllers/StoreController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'

interface StoreRouterDeps {
    controller: StoreController
    authenticate: RequestHandler
}

// Montado em /api/store. Qualquer um vê onde fica a loja (o mapa do pedido mostra);
// só o ADMIN muda.
export const createStoreRouter = ({ controller, authenticate }: StoreRouterDeps): Router => {
    const router = Router()
    router.get('/', controller.get)
    router.put('/', authenticate, authorize(UserRole.ADMIN), controller.save)
    return router
}

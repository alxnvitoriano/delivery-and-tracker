import { Router, type RequestHandler } from 'express'
import type { PushController } from '../controllers/PushController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'

interface PushRouterDeps {
    controller: PushController
    authenticate: RequestHandler
}

// Montado em /api/push. Só quem cuida de loja recebe o aviso de pedido novo:
// o lojista e o ADMIN (que responde pela loja da plataforma).
export const createPushRouter = ({ controller, authenticate }: PushRouterDeps): Router => {
    const router = Router()
    router.use(authenticate, authorize(UserRole.LOJISTA, UserRole.ADMIN))

    router.get('/public-key', controller.status)
    router.post('/subscriptions', controller.subscribe)
    router.delete('/subscriptions', controller.unsubscribe)

    return router
}

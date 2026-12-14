import { Router, type RequestHandler } from 'express'
import type { ProductController } from '../controllers/ProductController.js'
import { UserRole } from '../enums/UserRole.js'
import { optionalAuthentication } from '../middlewares/authenticate.js'
import { authorize } from '../middlewares/authorize.js'

interface ProductRouterDeps {
    controller: ProductController
    authenticate: RequestHandler
}

// Montado em /api/products. A loja lê sem login; só ADMIN cria e edita.
// Não há DELETE: o produto sai da loja com isActive=false e continua no banco.
export const createProductRouter = ({ controller, authenticate }: ProductRouterDeps): Router => {
    const router = Router()

    // vitrine: com token válido de ADMIN, também enxerga os ocultos
    const viewer = optionalAuthentication(authenticate)
    router.get('/', viewer, controller.list)
    router.get('/:id', viewer, controller.getById)

    // administração
    const adminOnly = [authenticate, authorize(UserRole.ADMIN)]
    router.post('/', adminOnly, controller.create)
    router.patch('/:id', adminOnly, controller.update)

    return router
}

import { Router, type RequestHandler } from 'express'
import type { ProductController } from '../controllers/ProductController.js'
import type { ReviewController } from '../controllers/ReviewController.js'
import { UserRole } from '../enums/UserRole.js'
import { optionalAuthentication } from '../middlewares/authenticate.js'
import { authorize } from '../middlewares/authorize.js'

interface ProductRouterDeps {
    controller: ProductController
    reviews: ReviewController
    authenticate: RequestHandler
}

// Montado em /api/products. A vitrine lê sem login; quem cuida da loja (ADMIN
// ou LOJISTA) cria e edita, e o service confere se o produto é da loja dele.
// Não há DELETE: o produto sai da loja com isActive=false e continua no banco.
export const createProductRouter = ({ controller, reviews, authenticate }: ProductRouterDeps): Router => {
    const router = Router()

    // vitrine: com token de quem cuida da loja, também enxerga os ocultos
    const viewer = optionalAuthentication(authenticate)
    router.get('/', viewer, controller.list)
    router.get('/:id', viewer, controller.getById)
    router.get('/:id/reviews', viewer, reviews.listByProduct)

    // o cliente que recebeu o produto dá (ou refaz) a nota dele
    router.put('/:id/review', authenticate, authorize(UserRole.CLIENTE), reviews.save)

    // painel da loja
    const storeStaff = [authenticate, authorize(UserRole.ADMIN, UserRole.LOJISTA)]
    router.post('/', storeStaff, controller.create)
    router.patch('/:id', storeStaff, controller.update)

    return router
}

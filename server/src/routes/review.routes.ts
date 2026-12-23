import { Router, type RequestHandler } from 'express'
import type { ReviewController } from '../controllers/ReviewController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'

interface ReviewRouterDeps {
    controller: ReviewController
    authenticate: RequestHandler
}

// Montado em /api/reviews. Todas as rotas exigem login; o service confere se o
// pedido é do cliente e se a avaliação é de um produto da loja. Ler as de um
// produto e avaliar ficam em /api/products/:id. Não há DELETE: a loja não apaga
// avaliação, e a plataforma só oculta.
export const createReviewRouter = ({ controller, authenticate }: ReviewRouterDeps): Router => {
    const router = Router()
    router.use(authenticate)

    const storeStaff = authorize(UserRole.ADMIN, UserRole.LOJISTA)

    router.get('/mine', authorize(UserRole.CLIENTE), controller.listOwn)
    router.get('/', storeStaff, controller.list)
    router.put('/:id/reply', storeStaff, controller.reply)
    router.patch('/:id/visibility', authorize(UserRole.ADMIN), controller.changeVisibility)

    return router
}

import { Router, type RequestHandler } from 'express'
import type { OptionGroupController } from '../controllers/OptionGroupController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'

interface OptionGroupRouterDeps {
    controller: OptionGroupController
    authenticate: RequestHandler
}

// Montado em /api/option-groups: os adicionais no painel da loja (ADMIN ou
// LOJISTA; o service confere a loja). O cliente recebe os grupos dentro de cada
// produto, em /api/products.
export const createOptionGroupRouter = ({ controller, authenticate }: OptionGroupRouterDeps): Router => {
    const router = Router()
    router.use(authenticate, authorize(UserRole.ADMIN, UserRole.LOJISTA))

    router.get('/', controller.list)
    router.post('/', controller.create)
    router.put('/:id', controller.update)
    router.patch('/:id/options/:optionId', controller.setOptionAvailability)
    router.delete('/:id', controller.delete)

    return router
}

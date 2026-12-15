import { Router, type RequestHandler } from 'express'
import type { AddressController } from '../controllers/AddressController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'

interface AddressRouterDeps {
    controller: AddressController
    authenticate: RequestHandler
}

// Montado em /api/addresses. Endereços servem para fazer pedidos, então são
// só do CLIENTE; cada um vê e altera apenas os próprios.
export const createAddressRouter = ({ controller, authenticate }: AddressRouterDeps): Router => {
    const router = Router()
    router.use(authenticate, authorize(UserRole.CLIENTE))

    router.get('/', controller.list)
    router.post('/', controller.create)
    router.patch('/:id', controller.update)
    router.delete('/:id', controller.remove)

    return router
}

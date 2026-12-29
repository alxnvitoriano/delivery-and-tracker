import { Router, type RequestHandler } from 'express'
import type { OrderController } from '../controllers/OrderController.js'
import { UserRole } from '../enums/UserRole.js'
import { authorize } from '../middlewares/authorize.js'

interface OrderRouterDeps {
    controller: OrderController
    authenticate: RequestHandler
    // limite de pedidos por cliente
    orderLimiter: RequestHandler
    // limite de envios da posição do entregador
    locationLimiter: RequestHandler
}

// Montado em /api/orders. Todas as rotas exigem login. O papel de cada uma
// fica declarado aqui; se o pedido é da pessoa (dono, loja ou entregador dele)
// é conferido no OrderService.
export const createOrderRouter = ({ controller, authenticate, orderLimiter, locationLimiter }: OrderRouterDeps): Router => {
    const router = Router()
    router.use(authenticate)

    const customer = authorize(UserRole.CLIENTE)
    const admin = authorize(UserRole.ADMIN)
    // a loja: o LOJISTA (só os pedidos da loja dele) ou o ADMIN da plataforma
    const store = authorize(UserRole.ADMIN, UserRole.LOJISTA)
    const partner = authorize(UserRole.ENTREGADOR)

    // cliente
    router.post('/quote', customer, controller.quote)
    router.post('/', customer, orderLimiter, controller.create)
    router.get('/mine', customer, controller.listMine)

    // listas da loja e do entregador
    router.get('/deliveries', partner, controller.listDeliveries)
    router.put('/deliveries/location', partner, locationLimiter, controller.updateLocation)
    router.get('/', store, controller.list)
    // gráfico do painel e taxas da plataforma; antes de /:id, para "revenue" e
    // "fees" não serem lidos como um id
    router.get('/revenue', store, controller.revenue)
    router.get('/fees', admin, controller.fees)

    // um pedido: dono, a loja do pedido ou o entregador dele
    router.get('/:id', controller.getById)
    // rota no mapa até a casa do cliente (as mesmas pessoas que veem o pedido)
    router.get('/:id/route', controller.getRoute)

    // etapas
    router.post('/:id/confirm', store, controller.confirm)
    router.post('/:id/assign', store, controller.assign)
    router.post('/:id/cancel', authorize(UserRole.CLIENTE, UserRole.ADMIN, UserRole.LOJISTA), controller.cancel)
    // o dinheiro sai da conta da loja: ela mesma tenta de novo
    router.post('/:id/refund', store, controller.retryRefund)
    router.post('/:id/pack', partner, controller.pack)
    router.post('/:id/dispatch', partner, controller.dispatch)
    router.post('/:id/deliver', partner, controller.deliver)
    router.post('/:id/release', partner, controller.release)

    return router
}

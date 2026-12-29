import { Router, type RequestHandler } from 'express'
import type { PaymentAccountController } from '../controllers/PaymentAccountController.js'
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

// Montado em /api/stores: o painel das lojas. Todas as rotas exigem login. O
// ADMIN lista e cria lojas e decide a situação delas na vitrine; ler e editar
// uma loja é do ADMIN ou dos lojistas dela (conferido nos services).
export const createStoresRouter = ({
    controller,
    paymentAccounts,
    authenticate,
}: StoreRouterDeps & { paymentAccounts: PaymentAccountController }): Router => {
    const router = Router()
    router.use(authenticate)

    const adminOnly = authorize(UserRole.ADMIN)
    const storeStaff = authorize(UserRole.ADMIN, UserRole.LOJISTA)

    router.get('/', adminOnly, controller.list)
    router.post('/', adminOnly, controller.create)
    router.get('/:id', storeStaff, controller.getById)
    router.patch('/:id', storeStaff, controller.update)
    router.patch('/:id/status', adminOnly, controller.changeStatus)
    router.put('/:id/location', storeStaff, controller.updateLocation)

    // conta do Mercado Pago em que a loja recebe os pagamentos online
    router.post('/payment-account/callback', storeStaff, paymentAccounts.callback)
    router.get('/:id/payment-account', storeStaff, paymentAccounts.get)
    router.post('/:id/payment-account/connect', storeStaff, paymentAccounts.connect)
    router.delete('/:id/payment-account', storeStaff, paymentAccounts.disconnect)

    return router
}

// Montado em /api/showcase: a vitrine lê as lojas aprovadas sem login
export const createShowcaseRouter = ({ controller }: Pick<StoreRouterDeps, 'controller'>): Router => {
    const router = Router()
    router.get('/stores', controller.showcaseList)
    router.get('/stores/:slug', controller.showcaseGet)
    router.get('/stores/:slug/partner-invite', controller.partnerInvite)
    return router
}

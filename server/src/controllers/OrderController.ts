import type { Request, Response } from 'express'
import { ipKeyGenerator } from 'express-rate-limit'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { CardAttemptLimiter } from '../services/CardAttemptLimiter.js'
import type { OrderService } from '../services/OrderService.js'
import type { AuthUser } from '../types/auth.js'
import type { OrderPage } from '../types/order.js'
import { toPublicFeeReport, toPublicOrder, toPublicQuote, toPublicRevenue } from '../utils/orderMapper.js'
import { sendSuccess } from '../utils/response.js'
import {
    validateAssign,
    validateCancel,
    validateCreateOrder,
    validateDeliver,
    validateDeliveryListQuery,
    validateFeesQuery,
    validateLocation,
    validateOrderId,
    validateOrderListQuery,
    validateQuote,
    validateRelease,
    validateRevenueQuery,
} from '../validators/order.validator.js'

const toPublicPage = (page: OrderPage, viewer: AuthUser) => ({
    ...page,
    items: page.items.map((order) => toPublicOrder(order, viewer)),
})

export class OrderController {
    constructor(
        private readonly orderService: OrderService,
        private readonly cardAttempts: CardAttemptLimiter
    ) {}

    // POST /api/orders/quote (CLIENTE): preços atuais do carrinho, sem gravar
    quote = async (req: Request, res: Response): Promise<void> => {
        const cart = await this.orderService.quote(validateQuote(req.body))
        sendSuccess(res, 200, { quote: toPublicQuote(cart) })
    }

    // POST /api/orders (CLIENTE)
    create = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const input = validateCreateOrder(req.body)
        const place = () => this.orderService.create(viewer, input)
        const order = input.card
            ? // o ipKeyGenerator junta os endereços IPv6 da mesma rede
              await this.cardAttempts.run({ userId: viewer.id, ip: ipKeyGenerator(req.ip ?? '') }, place)
            : await place()
        sendSuccess(res, 201, { order: toPublicOrder(order, viewer) })
    }

    // GET /api/orders/mine?status=&page=&limit= (CLIENTE)
    listMine = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const page = await this.orderService.listMine(viewer.id, validateOrderListQuery(req.query))
        sendSuccess(res, 200, toPublicPage(page, viewer))
    }

    // GET /api/orders/deliveries?active=&page=&limit= (ENTREGADOR)
    listDeliveries = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const page = await this.orderService.listDeliveries(viewer.id, validateDeliveryListQuery(req.query))
        sendSuccess(res, 200, toPublicPage(page, viewer))
    }

    // PUT /api/orders/deliveries/location { lat, lng } (ENTREGADOR): a posição
    // vai para os pedidos que estão saindo para entrega com ele
    updateLocation = async (req: Request, res: Response): Promise<void> => {
        const updated = await this.orderService.updateLocation(getAuthUser(req), validateLocation(req.body))
        sendSuccess(res, 200, { updated })
    }

    // GET /api/orders?storeId=&status=&page=&limit= (ADMIN ou LOJISTA, só a loja dele)
    list = async (req: Request, res: Response): Promise<void> => {
        const page = await this.orderService.listForStore(validateOrderListQuery(req.query), getAuthUser(req))
        sendSuccess(res, 200, toPublicPage(page, getAuthUser(req)))
    }

    // GET /api/orders/revenue?storeId=&groupBy= (ADMIN ou LOJISTA, só a loja dele)
    revenue = async (req: Request, res: Response): Promise<void> => {
        const query = validateRevenueQuery(req.query)
        const periods = await this.orderService.revenue(query, getAuthUser(req))
        sendSuccess(res, 200, toPublicRevenue(query.groupBy, periods))
    }

    // GET /api/orders/fees?month=AAAA-MM (ADMIN)
    fees = async (req: Request, res: Response): Promise<void> => {
        const { month } = validateFeesQuery(req.query)
        sendSuccess(res, 200, toPublicFeeReport(month, await this.orderService.fees(month)))
    }

    // GET /api/orders/:id (dono, a loja do pedido ou o entregador dele)
    getById = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const order = await this.orderService.getById(validateOrderId(req.params.id), viewer)
        sendSuccess(res, 200, { order: toPublicOrder(order, viewer) })
    }

    // GET /api/orders/:id/route (dono, a loja do pedido ou o entregador dele)
    // route: null quando não há rota a mostrar
    getRoute = async (req: Request, res: Response): Promise<void> => {
        const route = await this.orderService.getRoute(validateOrderId(req.params.id), getAuthUser(req))
        sendSuccess(res, 200, { route })
    }

    // POST /api/orders/:id/confirm (loja do pedido)
    confirm = async (req: Request, res: Response): Promise<void> => {
        const order = await this.orderService.confirm(validateOrderId(req.params.id), getAuthUser(req))
        sendSuccess(res, 200, { order: toPublicOrder(order, getAuthUser(req)) })
    }

    // POST /api/orders/:id/assign { partnerId } (loja do pedido)
    assign = async (req: Request, res: Response): Promise<void> => {
        const id = validateOrderId(req.params.id)
        const order = await this.orderService.assign(id, validateAssign(req.body).partnerId, getAuthUser(req))
        sendSuccess(res, 200, { order: toPublicOrder(order, getAuthUser(req)) })
    }

    // POST /api/orders/:id/cancel { reason? } (dono ou loja do pedido)
    cancel = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const id = validateOrderId(req.params.id)
        const order = await this.orderService.cancel(id, viewer, validateCancel(req.body).reason)
        sendSuccess(res, 200, { order: toPublicOrder(order, viewer) })
    }

    // POST /api/orders/:id/refund (loja do pedido): nova tentativa do estorno que falhou
    retryRefund = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const order = await this.orderService.retryRefund(validateOrderId(req.params.id), viewer)
        sendSuccess(res, 200, { order: toPublicOrder(order, viewer) })
    }

    // POST /api/orders/:id/pack (ENTREGADOR do pedido)
    pack = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const order = await this.orderService.pack(validateOrderId(req.params.id), viewer)
        sendSuccess(res, 200, { order: toPublicOrder(order, viewer) })
    }

    // POST /api/orders/:id/dispatch (ENTREGADOR do pedido)
    dispatch = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const order = await this.orderService.dispatch(validateOrderId(req.params.id), viewer)
        sendSuccess(res, 200, { order: toPublicOrder(order, viewer) })
    }

    // POST /api/orders/:id/deliver { code } (ENTREGADOR do pedido)
    deliver = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const id = validateOrderId(req.params.id)
        const order = await this.orderService.deliver(id, viewer, validateDeliver(req.body).code)
        sendSuccess(res, 200, { order: toPublicOrder(order, viewer) })
    }

    // POST /api/orders/:id/release { reason } (ENTREGADOR do pedido)
    release = async (req: Request, res: Response): Promise<void> => {
        const viewer = getAuthUser(req)
        const id = validateOrderId(req.params.id)
        const order = await this.orderService.release(id, viewer, validateRelease(req.body).reason)
        sendSuccess(res, 200, { order: toPublicOrder(order, viewer) })
    }
}

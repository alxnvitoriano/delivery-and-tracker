import type { OrdersConfig } from '../config/env.js'
import {
    FINAL_STATUSES,
    ORDER_STATUSES,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
    WITH_PARTNER_STATUSES,
    isOnlinePayment,
} from '../enums/OrderStatus.js'
import { PartnerStatus } from '../enums/PartnerStatus.js'
import { StoreStatus } from '../enums/StoreStatus.js'
import { UserRole } from '../enums/UserRole.js'
import { Errors, OrderItemChangedError, type ErrorDetails } from '../errors/AppError.js'
import type { AddressRepository } from '../repositories/AddressRepository.js'
import type {
    OrderDetails,
    OrderListFilter,
    OrderRepository,
    StatusChange,
    StoreFees,
} from '../repositories/OrderRepository.js'
import type { ProductRepository } from '../repositories/ProductRepository.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { UserRepository } from '../repositories/UserRepository.js'
import type { AuthUser } from '../types/auth.js'
import type { OrderPage, OrderRoute, PricedCart, PricedLine } from '../types/order.js'
import type { Clock } from '../utils/clock.js'
import { OUTSIDE_DELIVERY_AREA_MESSAGE, deliveryAreaProblem } from '../utils/deliveryArea.js'
import { deliveryCodeMatches, generateDeliveryCode } from '../utils/deliveryCode.js'
import { PLATFORM_FEE_CENTS, deliveryFeeFor, formatReais } from '../utils/pricing.js'
import { cartLineKey, chosenOptions, optionsProblem } from '../utils/productOptions.js'
import { businessDay, monthRange, revenuePeriods, sumByPeriod, type RevenuePeriod } from '../utils/revenuePeriods.js'
import { managesStore, panelStoreScope } from '../utils/storeAccess.js'
import type { GeoService } from './GeoService.js'
import type { OrderNotifier } from './OrderNotifier.js'
import type { PaymentService } from './PaymentService.js'
import {
    ORDER_NOT_FOUND_MESSAGE,
    type CartItemInput,
    type CreateOrderInput,
    type DeliveryListQuery,
    type GeoPoint,
    type OrderListQuery,
    type RevenueQuery,
} from '../validators/order.validator.js'

export interface OrderServiceDeps {
    orders: OrderRepository
    products: ProductRepository
    addresses: AddressRepository
    users: UserRepository
    config: OrdersConfig
    payments: PaymentService
    notifier: OrderNotifier
    geo: GeoService
    store: StoreRepository
    clock: Clock
}

// o cliente cancela até a loja passar o pedido a um entregador (inclusive antes de pagar)
const CUSTOMER_CANCELLABLE: readonly OrderStatus[] = [
    OrderStatus.AWAITING_PAYMENT,
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
]
// a loja cancela em qualquer etapa antes da entrega
const STORE_CANCELLABLE: readonly OrderStatus[] = ORDER_STATUSES.filter((status) => !FINAL_STATUSES.includes(status))

type Transition = Omit<StatusChange, 'orderId' | 'from' | 'expectedPartnerId'>

// Pedidos e suas etapas. Quem pode fazer o quê:
// - CLIENTE: cota o carrinho, faz o pedido e cancela até ele ir para um entregador
// - loja (LOJISTA nos pedidos da loja dele, ADMIN em qualquer loja): confirma,
//   escolhe o entregador e cancela antes da entrega
// - ENTREGADOR: embala, sai para entrega, conclui com o código do cliente ou
//   devolve o pedido para a loja escolher outro entregador
// Pedido que a pessoa não pode ver responde como inexistente (404).
export class OrderService {
    constructor(private readonly deps: OrderServiceDeps) {}

    // Preços atuais do carrinho, sem gravar nada, com as regras de entrega da
    // loja. O carrinho é de uma loja só. Item que saiu da loja (ou de loja fora
    // da vitrine), que a loja marcou como indisponível ou com adicionais que não
    // valem mais vira 409, com o motivo por item; loja fechada também é 409.
    async quote(items: CartItemInput[]): Promise<PricedCart> {
        const products = await this.deps.products.findManyByIds([...new Set(items.map((item) => item.productId))])
        const byId = new Map(products.map((product) => [product.id, product]))

        const storeIds = new Set(products.map((product) => product.storeId))
        if (storeIds.size > 1) {
            throw Errors.validation({ items: 'O carrinho só pode ter itens de uma loja. Faça um pedido para cada loja.' })
        }
        const [storeId] = storeIds
        const store = storeId === undefined ? null : await this.deps.store.findById(storeId)
        const storeActive = store?.status === StoreStatus.ACTIVE

        const problems: ErrorDetails = {}
        const lines: PricedLine[] = []
        for (const { productId, quantity, optionIds } of items) {
            const product = byId.get(productId)
            const sellable = product?.isActive && product.isAvailable && storeActive
            const problem = sellable ? optionsProblem(product.optionGroups, optionIds) : 'Produto indisponível.'
            if (!product || problem !== null) {
                problems[cartLineKey(productId, optionIds)] = problem ?? 'Produto indisponível.'
                continue
            }
            const options = chosenOptions(product.optionGroups, optionIds)
            const unitPriceCents = options.reduce((sum, option) => sum + option.priceCents, product.priceCents)
            lines.push({ product, quantity, options, unitPriceCents })
        }
        if (Object.keys(problems).length > 0 || !store) throw Errors.itemsUnavailable(problems)
        if (!store.isOpen) throw Errors.storeClosed(store.name)

        const subtotalCents = lines.reduce((sum, { unitPriceCents, quantity }) => sum + unitPriceCents * quantity, 0)
        if (subtotalCents < store.minOrderCents) {
            throw Errors.validation({
                items: `O pedido mínimo de ${store.name} é R$ ${formatReais(store.minOrderCents)}, sem a entrega.`,
            })
        }
        const deliveryFeeCents = deliveryFeeFor(subtotalCents, store)
        return {
            store,
            lines,
            subtotalCents,
            deliveryFeeCents,
            platformFeeCents: PLATFORM_FEE_CENTS,
            totalCents: subtotalCents + deliveryFeeCents + PLATFORM_FEE_CENTS,
            freeDeliveryAboveCents: store.freeDeliveryAboveCents,
        }
    }

    async create(customer: AuthUser, input: CreateOrderInput): Promise<OrderDetails> {
        const address = await this.deps.addresses.findOwned(input.addressId, customer.id)
        if (!address) throw Errors.validation({ addressId: 'Endereço não encontrado.' })
        // sem o ponto no mapa não há destino para a rota (endereços de antes da busca)
        if (address.lat === null || address.lng === null) {
            throw Errors.validation({ addressId: 'Confirme o ponto deste endereço no mapa antes de fazer o pedido.' })
        }
        // endereços salvos antes do limite da área de entrega
        if (deliveryAreaProblem(address)) throw Errors.validation({ addressId: OUTSIDE_DELIVERY_AREA_MESSAGE })

        const cart = await this.quote(input.items)
        if (input.expectedTotalCents !== undefined && input.expectedTotalCents !== cart.totalCents) {
            throw Errors.priceChanged()
        }
        if (input.changeForCents !== null && input.changeForCents <= cart.totalCents) {
            throw Errors.validation({
                changeFor: `O troco deve ser para um valor acima do total (R$ ${formatReais(cart.totalCents)}).`,
            })
        }
        const { payments } = this.deps
        const online = isOnlinePayment(input.paymentMethod)
        // a conta da loja que recebe; sem ela, a loja só aceita pagamento na entrega
        const account = online ? await payments.accountFor(cart.store.id) : null
        if (online && !account) {
            throw Errors.validation({ paymentMethod: 'Pagamento online indisponível no momento. Escolha pagar na entrega.' })
        }
        if (input.card && input.card.installments > payments.cardMaxInstallments) {
            const max = payments.cardMaxInstallments
            throw Errors.validation({ 'card.installments': max === 1 ? 'Só pagamento à vista.' : `Até ${max} parcelas.` })
        }

        let order: OrderDetails
        try {
            order = await this.deps.orders.create({
                userId: customer.id,
                storeId: cart.store.id,
                // online: a loja só vê o pedido depois de pago
                status: online ? OrderStatus.AWAITING_PAYMENT : OrderStatus.PENDING,
                paymentMethod: input.paymentMethod,
                payment: account
                    ? {
                          accountId: account.id,
                          amountCents: cart.totalCents,
                          applicationFeeCents: cart.platformFeeCents,
                          expiresAt: input.paymentMethod === PaymentMethod.PIX ? payments.pixExpiresAt(this.deps.clock()) : null,
                      }
                    : null,
                changeForCents: input.changeForCents,
                subtotalCents: cart.subtotalCents,
                deliveryFeeCents: cart.deliveryFeeCents,
                platformFeeCents: cart.platformFeeCents,
                totalCents: cart.totalCents,
                shipping: {
                    label: address.label,
                    address: address.address,
                    city: address.city,
                    state: address.state,
                    zip: address.zip,
                    lat: address.lat,
                    lng: address.lng,
                },
                deliveryCode: generateDeliveryCode(),
                items: cart.lines.map(({ product, quantity, options, unitPriceCents }) => ({
                    productId: product.id,
                    name: product.name,
                    image: product.image,
                    unit: product.unit,
                    priceCents: unitPriceCents,
                    quantity,
                    options,
                })),
            })
        } catch (error) {
            if (!(error instanceof OrderItemChangedError)) throw error
            // A loja mexeu num produto entre a cotação e a gravação.
            // A nova cotação diz o que mudou; se tudo segue disponível, foi o preço.
            await this.quote(input.items)
            throw Errors.priceChanged()
        }
        if (online) return payments.start(order, input.card)
        await this.deps.notifier.received(order)
        return order
    }

    async getById(id: string, viewer: AuthUser): Promise<OrderDetails> {
        const order = await this.deps.orders.findById(id)
        if (!order || !canView(order, viewer)) throw Errors.notFound(ORDER_NOT_FOUND_MESSAGE)
        // o cliente esperando o Pix vê o pagamento confirmado sem depender do webhook
        if (order.userId === viewer.id && order.status === OrderStatus.AWAITING_PAYMENT) {
            return this.deps.payments.sync(order)
        }
        return order
    }

    // Rota até a casa do cliente: do entregador, quando ele saiu e a posição chegou;
    // antes disso, da loja do pedido. null quando não há rota a mostrar (pedido encerrado,
    // endereço sem ponto, loja sem endereço ou nenhum caminho por ruas).
    async getRoute(id: string, viewer: AuthUser): Promise<OrderRoute | null> {
        const order = await this.deps.orders.findById(id)
        if (!order || !canView(order, viewer)) throw Errors.notFound(ORDER_NOT_FOUND_MESSAGE)
        if (FINAL_STATUSES.includes(order.status) || order.status === OrderStatus.AWAITING_PAYMENT) return null
        if (order.shippingLat === null || order.shippingLng === null) return null
        const to = { lat: order.shippingLat, lng: order.shippingLng }

        const partnerOnTheWay =
            order.status === OrderStatus.OUT_FOR_DELIVERY && order.partnerLat !== null && order.partnerLng !== null
        let from: GeoPoint
        if (partnerOnTheWay) {
            from = { lat: order.partnerLat!, lng: order.partnerLng! }
        } else {
            const { lat, lng } = order.store
            if (lat === null || lng === null) return null
            from = { lat, lng }
        }
        const route = await this.deps.geo.route(from, to)
        return route && { from: partnerOnTheWay ? 'partner' : 'store', ...route }
    }

    // CLIENTE: os próprios pedidos (de todas as lojas, ou de uma)
    listMine(customerId: string, { storeId, status, page, limit }: OrderListQuery): Promise<OrderPage> {
        return this.page({ userId: customerId, storeId, statuses: status && [status] }, page, limit)
    }

    // ENTREGADOR: os pedidos que estão ou estiveram com ele
    listDeliveries(partnerUserId: string, { active, page, limit }: DeliveryListQuery): Promise<OrderPage> {
        const statuses = active === undefined ? undefined : active ? WITH_PARTNER_STATUSES : FINAL_STATUSES
        return this.page({ partnerUserId, statuses }, page, limit)
    }

    // painel: os da loja (o LOJISTA só vê a dele; o ADMIN, uma ou todas), menos
    // os pagos online que ainda não foram pagos
    listForStore({ storeId, status, page, limit }: OrderListQuery, viewer: AuthUser): Promise<OrderPage> {
        const scoped = panelStoreScope(viewer, storeId)
        return this.page({ storeId: scoped, statuses: status && [status], storeVisible: true }, page, limit)
    }

    // Faturamento da loja no painel: o total dos pedidos entregues (produtos e
    // taxa de entrega), no dia da entrega. Cancelados e estornados não entram,
    // porque um pedido entregue não pode mais ser cancelado.
    async revenue({ storeId, groupBy }: RevenueQuery, viewer: AuthUser): Promise<RevenuePeriod[]> {
        const scoped = panelStoreScope(viewer, storeId)
        const periods = revenuePeriods(businessDay(this.deps.clock()), groupBy)
        const days = await this.deps.orders.dailyRevenue({ storeId: scoped, fromDay: periods[0].start })
        return sumByPeriod(days, periods)
    }

    // ADMIN: a taxa da plataforma nos pedidos entregues num mês (AAAA-MM), por loja.
    // A dos pedidos pagos online já caiu na conta da plataforma; a dos pagos na
    // entrega é só o registro do que a loja deve (nada é cobrado por aqui).
    fees(month: string): Promise<StoreFees[]> {
        return this.deps.orders.feesByStore(monthRange(month))
    }

    // loja: tenta de novo o estorno automático que falhou (o dinheiro sai da
    // conta dela, que pode ter ficado sem saldo)
    async retryRefund(id: string, viewer: AuthUser): Promise<OrderDetails> {
        return this.deps.payments.retryRefund(await this.findForStore(id, viewer))
    }

    // loja: aceita o pedido
    async confirm(id: string, viewer: AuthUser): Promise<OrderDetails> {
        const order = await this.findForStore(id, viewer)
        return this.move(order, [OrderStatus.PENDING], 'Só pedidos aguardando confirmação podem ser confirmados.', {
            to: OrderStatus.CONFIRMED,
            actorRole: viewer.role,
            note: '',
        })
    }

    // loja: passa o pedido a um entregador disponível da loja do pedido, ou
    // troca o entregador enquanto o pedido ainda não foi embalado
    async assign(id: string, partnerUserId: string, viewer: AuthUser): Promise<OrderDetails> {
        const order = await this.findForStore(id, viewer)
        const from = [OrderStatus.CONFIRMED, OrderStatus.ASSIGNED]
        const message = 'Só pedidos confirmados e ainda não embalados podem receber um entregador.'
        requireStatus(order, from, message)

        const partner = await this.deps.users.findById(partnerUserId)
        const profile = partner?.deliveryPartner
        // entregador de outra loja responde como inexistente
        if (
            !partner ||
            !profile ||
            partner.role !== UserRole.ENTREGADOR ||
            !partner.isActive ||
            profile.storeId !== order.storeId
        ) {
            throw Errors.validation({ partnerId: 'Entregador não encontrado.' })
        }
        if (profile.status !== PartnerStatus.APPROVED) {
            throw Errors.validation({ partnerId: 'O cadastro deste entregador ainda não foi aprovado.' })
        }
        if (!profile.isAvailable) throw Errors.validation({ partnerId: 'Este entregador está indisponível no momento.' })
        if (order.deliveryPartnerId === profile.id) throw Errors.invalidOperation('Este entregador já está com o pedido.')

        return this.move(order, from, message, {
            to: OrderStatus.ASSIGNED,
            deliveryPartnerId: profile.id,
            actorRole: viewer.role,
            note: `Entregador: ${partner.name}`,
        })
    }

    // ENTREGADOR: retirou e embalou o pedido
    async pack(id: string, partner: AuthUser): Promise<OrderDetails> {
        const order = await this.findForPartner(id, partner)
        return this.move(order, [OrderStatus.ASSIGNED], 'O pedido não está aguardando embalagem.', {
            to: OrderStatus.PACKED,
            actorRole: UserRole.ENTREGADOR,
            note: '',
        })
    }

    // ENTREGADOR: saiu para a entrega
    async dispatch(id: string, partner: AuthUser): Promise<OrderDetails> {
        const order = await this.findForPartner(id, partner)
        const dispatched = await this.move(order, [OrderStatus.PACKED], 'Embale o pedido antes de sair para a entrega.', {
            to: OrderStatus.OUT_FOR_DELIVERY,
            actorRole: UserRole.ENTREGADOR,
            note: '',
        })
        await this.deps.notifier.outForDelivery(dispatched)
        return dispatched
    }

    // ENTREGADOR: conclui com o código que o cliente informa. Pagamento na
    // entrega fica pago agora; o online já estava pago.
    async deliver(id: string, partner: AuthUser, code: string): Promise<OrderDetails> {
        const order = await this.findForPartner(id, partner)
        const from = [OrderStatus.OUT_FOR_DELIVERY]
        const message = 'Só pedidos que saíram para entrega podem ser concluídos.'
        requireStatus(order, from, message)

        const now = this.deps.clock()
        if (order.deliveryCodeLockedUntil && order.deliveryCodeLockedUntil > now) throw Errors.deliveryCodeLocked()
        if (!deliveryCodeMatches(order.deliveryCode, code)) {
            const { deliveryCodeMaxAttempts, deliveryCodeLockMs } = this.deps.config
            const locked = await this.deps.orders.registerFailedCodeAttempt(
                order.id,
                deliveryCodeMaxAttempts,
                new Date(now.getTime() + deliveryCodeLockMs)
            )
            throw locked ? Errors.deliveryCodeLocked() : Errors.deliveryCodeInvalid()
        }

        return this.move(order, from, message, {
            to: OrderStatus.DELIVERED,
            paidAt: order.paidAt ?? now,
            actorRole: UserRole.ENTREGADOR,
            note: '',
        })
    }

    // ENTREGADOR: posição atual, para o cliente acompanhar no mapa. Só vale para
    // os pedidos que estão saindo para entrega com ele; devolve quantos são
    // (0 avisa o app do entregador que não há o que compartilhar).
    updateLocation(partner: AuthUser, point: GeoPoint): Promise<number> {
        return this.deps.orders.updatePartnerLocation(partner.id, { ...point, at: this.deps.clock() })
    }

    // ENTREGADOR: desiste da entrega. O pedido volta para a loja, confirmado e
    // sem entregador, com o motivo na linha do tempo.
    async release(id: string, partner: AuthUser, reason: string): Promise<OrderDetails> {
        const order = await this.findForPartner(id, partner)
        return this.move(order, WITH_PARTNER_STATUSES, 'Este pedido não pode mais ser devolvido.', {
            to: OrderStatus.CONFIRMED,
            deliveryPartnerId: null,
            actorRole: UserRole.ENTREGADOR,
            note: reason,
        })
    }

    // CLIENTE (só o dono) ou a loja (LOJISTA da loja do pedido ou ADMIN), que
    // precisa informar o motivo.
    // Pedido pago online recebe estorno total; a cobrança ainda não paga é
    // cancelada no Mercado Pago.
    async cancel(id: string, viewer: AuthUser, reason: string): Promise<OrderDetails> {
        let order = await this.getById(id, viewer)
        const byStore = viewer.role === UserRole.ADMIN || viewer.role === UserRole.LOJISTA
        if (byStore && reason === '') throw Errors.validation({ reason: 'Informe o motivo do cancelamento.' })

        const { payments } = this.deps
        if (order.status === OrderStatus.AWAITING_PAYMENT) order = await payments.beforeCancel(order)
        // pedido que a loja nunca viu (online ainda sem pagamento) não gera e-mail
        const seenByStore = order.status !== OrderStatus.AWAITING_PAYMENT
        const paymentPending = order.payment?.status === PaymentStatus.PENDING
        const cancellable = byStore ? STORE_CANCELLABLE : CUSTOMER_CANCELLABLE
        const cancelled = await this.move(
            order,
            // Ainda sem pagamento: só cancela se continuar assim. Se a aprovação chegar
            // agora, vira conflito, e o novo cancelamento segue com estorno.
            seenByStore ? cancellable : [OrderStatus.AWAITING_PAYMENT],
            'O pedido já está com o entregador e não pode mais ser cancelado. Fale com a loja.',
            {
                to: OrderStatus.CANCELLED,
                actorRole: viewer.role,
                note: reason,
                payment: paymentPending ? { status: PaymentStatus.CANCELLED, checkedAt: this.deps.clock() } : undefined,
            }
        )
        // depois do estorno, para o e-mail dizer se o dinheiro já voltou
        const final = await payments.afterCancel(cancelled)
        if (seenByStore) await this.deps.notifier.cancelled(final, { by: byStore ? 'store' : 'customer', reason })
        return final
    }

    private async page(filter: Omit<OrderListFilter, 'skip' | 'take'>, page: number, limit: number): Promise<OrderPage> {
        const { items, total } = await this.deps.orders.list({ ...filter, skip: (page - 1) * limit, take: limit })
        return { items, total, page, limit }
    }

    // pedido de outra loja responde como inexistente
    private async findForStore(id: string, viewer: AuthUser): Promise<OrderDetails> {
        const order = await this.deps.orders.findById(id)
        if (!order || !managesStore(viewer, order.storeId)) throw Errors.notFound(ORDER_NOT_FOUND_MESSAGE)
        return order
    }

    // só o entregador que está com o pedido (ou que o entregou) enxerga
    private async findForPartner(id: string, partner: AuthUser): Promise<OrderDetails> {
        const order = await this.deps.orders.findById(id)
        if (!order || order.deliveryPartner?.user.id !== partner.id) throw Errors.notFound(ORDER_NOT_FOUND_MESSAGE)
        return order
    }

    private async move(
        order: OrderDetails,
        from: readonly OrderStatus[],
        message: string,
        change: Transition
    ): Promise<OrderDetails> {
        requireStatus(order, from, message)
        const updated = await this.deps.orders.changeStatus({
            ...change,
            orderId: order.id,
            from,
            expectedPartnerId: order.deliveryPartnerId,
        })
        // outra requisição mudou o pedido entre a leitura e a gravação
        if (!updated) throw Errors.orderStatusConflict()
        return updated
    }
}

function canView(order: OrderDetails, viewer: AuthUser): boolean {
    switch (viewer.role) {
        case UserRole.ADMIN:
        case UserRole.LOJISTA:
            return managesStore(viewer, order.storeId)
        case UserRole.CLIENTE:
            return order.userId === viewer.id
        case UserRole.ENTREGADOR:
            return order.deliveryPartner?.user.id === viewer.id
    }
}

function requireStatus(order: OrderDetails, from: readonly OrderStatus[], message: string): void {
    if (from.includes(order.status)) return
    if (order.status === OrderStatus.DELIVERED) throw Errors.orderStatusConflict('Este pedido já foi entregue.')
    if (order.status === OrderStatus.CANCELLED) throw Errors.orderStatusConflict('Este pedido já foi cancelado.')
    throw Errors.orderStatusConflict(message)
}

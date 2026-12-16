// Fonte única: os enums OrderStatus, PaymentMethod e PaymentStatus do schema do Prisma.
// Reexportados aqui para que o restante do código não dependa do client gerado.
import { OrderStatus, PaymentMethod, PaymentStatus } from '../generated/prisma/enums.js'

export { OrderStatus, PaymentMethod, PaymentStatus }

export const ORDER_STATUSES: readonly OrderStatus[] = Object.values(OrderStatus)

export const PAYMENT_METHODS: readonly PaymentMethod[] = Object.values(PaymentMethod)

// pagos pelo Mercado Pago antes de a loja ver o pedido
export const ONLINE_PAYMENT_METHODS: readonly PaymentMethod[] = [PaymentMethod.PIX, PaymentMethod.CARD_ONLINE]

// pagos na entrega: o pedido fica pago quando é entregue
export const OFFLINE_PAYMENT_METHODS: readonly PaymentMethod[] = [PaymentMethod.CASH, PaymentMethod.CARD_ON_DELIVERY]

export const isOnlinePayment = (method: PaymentMethod): boolean => ONLINE_PAYMENT_METHODS.includes(method)

// etapas em que o pedido já não muda
export const FINAL_STATUSES: readonly OrderStatus[] = [OrderStatus.DELIVERED, OrderStatus.CANCELLED]

// etapas com um entregador cuidando do pedido
export const WITH_PARTNER_STATUSES: readonly OrderStatus[] = [
    OrderStatus.ASSIGNED,
    OrderStatus.PACKED,
    OrderStatus.OUT_FOR_DELIVERY,
]

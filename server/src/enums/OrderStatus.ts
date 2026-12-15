// Fonte única: os enums OrderStatus e PaymentMethod do schema do Prisma.
// Reexportados aqui para que o restante do código não dependa do client gerado.
import { OrderStatus, PaymentMethod } from '../generated/prisma/enums.js'

export { OrderStatus, PaymentMethod }

export const ORDER_STATUSES: readonly OrderStatus[] = Object.values(OrderStatus)

// Só pagamento na entrega, por enquanto: Pix e cartão online esperam um gateway.
export const PAYMENT_METHODS: readonly PaymentMethod[] = Object.values(PaymentMethod)

// etapas em que o pedido já não muda
export const FINAL_STATUSES: readonly OrderStatus[] = [OrderStatus.DELIVERED, OrderStatus.CANCELLED]

// etapas com um entregador cuidando do pedido
export const WITH_PARTNER_STATUSES: readonly OrderStatus[] = [
    OrderStatus.ASSIGNED,
    OrderStatus.PACKED,
    OrderStatus.OUT_FOR_DELIVERY,
]

import type { OrderStatus, PaymentMethod } from '../enums/OrderStatus.js'
import type { UserRole } from '../enums/UserRole.js'
import type { Product } from '../generated/prisma/client.js'
import type { OrderDetails } from '../repositories/OrderRepository.js'

// Carrinho com os preços atuais do catálogo (centavos), antes de virar pedido
export interface PricedLine {
    product: Product
    quantity: number
}

export interface PricedCart {
    lines: PricedLine[]
    subtotalCents: number
    deliveryFeeCents: number
    totalCents: number
    freeDeliveryAboveCents: number
}

export interface OrderPage {
    items: OrderDetails[]
    total: number
    page: number
    limit: number
}

// ---- formatos das respostas: valores em reais, como o front exibe ----

export interface PublicQuote {
    items: {
        productId: string
        name: string
        image: string
        unit: string
        price: number
        quantity: number
        total: number
        stock: number
    }[]
    subtotal: number
    deliveryFee: number
    total: number
    // frete grátis quando o subtotal passa deste valor
    freeDeliveryAbove: number
}

export interface PublicOrderItem {
    // nulo se o produto deixou de existir
    productId: string | null
    name: string
    image: string
    unit: string
    price: number
    quantity: number
    total: number
}

export interface PublicOrderEvent {
    status: OrderStatus
    // quem fez a mudança: cliente, loja ou entregador
    actorRole: UserRole
    note: string
    createdAt: Date
}

export interface PublicOrder {
    id: string
    status: OrderStatus
    paymentMethod: PaymentMethod
    // "troco para", em dinheiro
    changeFor: number | null
    subtotal: number
    deliveryFee: number
    total: number
    paidAt: Date | null
    items: PublicOrderItem[]
    shippingAddress: {
        label: string
        address: string
        city: string
        state: string
        zip: string
        lat: number | null
        lng: number | null
    }
    // o e-mail só aparece para o dono e para a loja
    customer: { id: string; name: string; phone: string; email: string | null }
    deliveryPartner: { id: string; name: string; phone: string; vehicleType: string } | null
    // só para o dono, enquanto o pedido não termina
    deliveryCode: string | null
    // última posição do entregador, só enquanto o pedido sai para entrega
    partnerLocation: { lat: number; lng: number; updatedAt: Date } | null
    statusHistory: PublicOrderEvent[]
    createdAt: Date
    updatedAt: Date
}

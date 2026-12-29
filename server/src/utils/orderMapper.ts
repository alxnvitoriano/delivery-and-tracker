import { FINAL_STATUSES, OrderStatus, PaymentStatus } from '../enums/OrderStatus.js'
import { UserRole } from '../enums/UserRole.js'
import type { OrderDetails, StoreFees } from '../repositories/OrderRepository.js'
import type { AuthUser } from '../types/auth.js'
import type { PricedCart, PublicFeeReport, PublicOrder, PublicPayment, PublicQuote, PublicRevenue } from '../types/order.js'
import { rejectionMessage } from './paymentMessages.js'
import { toReais } from './pricing.js'
import type { RevenueGrouping, RevenuePeriod, RevenueSum } from './revenuePeriods.js'

// O banco guarda centavos; as respostas usam reais. O que aparece depende de
// quem pede: o código de entrega é só do dono, o e-mail do cliente não vai
// para o entregador, e as tentativas erradas do código nunca saem daqui.
export const toPublicOrder = (order: OrderDetails, viewer: AuthUser): PublicOrder => {
    const isOwner = order.userId === viewer.id
    return {
        id: order.id,
        store: {
            id: order.store.id,
            slug: order.store.slug,
            name: order.store.name,
            phone: order.store.phone,
            pickupAddress: order.store.address
                ? `${order.store.address} - ${order.store.city}/${order.store.state}`
                : null,
        },
        status: order.status,
        paymentMethod: order.paymentMethod,
        changeFor: order.changeForCents === null ? null : toReais(order.changeForCents),
        subtotal: toReais(order.subtotalCents),
        deliveryFee: toReais(order.deliveryFeeCents),
        platformFee: toReais(order.platformFeeCents),
        total: toReais(order.totalCents),
        paidAt: order.paidAt,
        payment: toPublicPayment(order, isOwner),
        items: order.items.map((item) => ({
            productId: item.productId,
            name: item.name,
            image: item.image,
            unit: item.unit,
            price: toReais(item.priceCents),
            options: item.options.map((option) => ({
                groupName: option.groupName,
                name: option.name,
                price: toReais(option.priceCents),
            })),
            quantity: item.quantity,
            total: toReais(item.priceCents * item.quantity),
        })),
        shippingAddress: {
            label: order.shippingLabel,
            address: order.shippingAddress,
            city: order.shippingCity,
            state: order.shippingState,
            zip: order.shippingZip,
            lat: order.shippingLat,
            lng: order.shippingLng,
        },
        customer: {
            id: order.user.id,
            name: order.user.name,
            phone: order.user.phone ?? '',
            // a loja precisa só de nome e telefone para a entrega; o e-mail fica com a plataforma
            email: isOwner || viewer.role === UserRole.ADMIN ? order.user.email : null,
        },
        deliveryPartner: order.deliveryPartner
            ? {
                  id: order.deliveryPartner.user.id,
                  name: order.deliveryPartner.user.name,
                  phone: order.deliveryPartner.user.phone ?? '',
                  vehicleType: order.deliveryPartner.vehicleType,
              }
            : null,
        // aguardando pagamento, o pedido ainda não existe para a loja: sem código
        deliveryCode:
            isOwner && !FINAL_STATUSES.includes(order.status) && order.status !== OrderStatus.AWAITING_PAYMENT
                ? order.deliveryCode
                : null,
        partnerLocation:
            order.status === OrderStatus.OUT_FOR_DELIVERY &&
            order.partnerLat !== null &&
            order.partnerLng !== null &&
            order.partnerLocatedAt !== null
                ? { lat: order.partnerLat, lng: order.partnerLng, updatedAt: order.partnerLocatedAt }
                : null,
        statusHistory: order.statusHistory.map((event) => ({
            status: event.status,
            actorRole: event.actorRole,
            note: event.note,
            createdAt: event.createdAt,
        })),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
    }
}

function toPublicPayment({ payment }: OrderDetails, isOwner: boolean): PublicPayment | null {
    if (!payment) return null
    const waiting = payment.status === PaymentStatus.PENDING
    return {
        status: payment.status,
        message: payment.status === PaymentStatus.REJECTED ? rejectionMessage(payment.statusDetail) : null,
        expiresAt: payment.expiresAt,
        refundedAt: payment.refundedAt,
        pix:
            isOwner && waiting && payment.pixQrCode
                ? { qrCode: payment.pixQrCode, qrCodeBase64: payment.pixQrCodeBase64, ticketUrl: payment.pixTicketUrl }
                : null,
    }
}

export const toPublicQuote = (cart: PricedCart): PublicQuote => ({
    items: cart.lines.map(({ product, quantity, options, unitPriceCents }) => ({
        productId: product.id,
        name: product.name,
        image: product.image,
        unit: product.unit,
        basePrice: toReais(product.priceCents),
        options: options.map(({ priceCents, ...option }) => ({ ...option, price: toReais(priceCents) })),
        price: toReais(unitPriceCents),
        quantity,
        total: toReais(unitPriceCents * quantity),
    })),
    subtotal: toReais(cart.subtotalCents),
    deliveryFee: toReais(cart.deliveryFeeCents),
    platformFee: toReais(cart.platformFeeCents),
    total: toReais(cart.totalCents),
    freeDeliveryAbove: cart.freeDeliveryAboveCents === null ? null : toReais(cart.freeDeliveryAboveCents),
    store: { id: cart.store.id, slug: cart.store.slug, name: cart.store.name },
})

// soma em centavos e só então passa para reais, para não acumular arredondamento
const toPublicSum = (sums: RevenueSum[]) => ({
    total: toReais(sums.reduce((sum, { totalCents }) => sum + totalCents, 0)),
    platformFee: toReais(sums.reduce((sum, { platformFeeCents }) => sum + platformFeeCents, 0)),
    orders: sums.reduce((sum, { orders }) => sum + orders, 0),
})

export const toPublicRevenue = (groupBy: RevenueGrouping, periods: RevenuePeriod[]): PublicRevenue => ({
    groupBy,
    ...toPublicSum(periods),
    periods: periods.map((period) => ({ start: period.start, end: period.end, ...toPublicSum([period]) })),
})

const toFeeSum = (stores: StoreFees[]) => ({
    ...toPublicSum(stores),
    onlineFee: toReais(stores.reduce((sum, { onlineFeeCents }) => sum + onlineFeeCents, 0)),
})

export const toPublicFeeReport = (month: string, stores: StoreFees[]): PublicFeeReport => ({
    month,
    ...toFeeSum(stores),
    stores: stores.map((fees) => ({ ...fees.store, ...toFeeSum([fees]) })),
})

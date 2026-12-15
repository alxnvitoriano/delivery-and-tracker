import { FINAL_STATUSES, OrderStatus } from '../enums/OrderStatus.js'
import { UserRole } from '../enums/UserRole.js'
import type { OrderDetails } from '../repositories/OrderRepository.js'
import type { AuthUser } from '../types/auth.js'
import type { PricedCart, PublicOrder, PublicQuote } from '../types/order.js'
import { toReais } from './pricing.js'

// O banco guarda centavos; as respostas usam reais. O que aparece depende de
// quem pede: o código de entrega é só do dono, o e-mail do cliente não vai
// para o entregador, e as tentativas erradas do código nunca saem daqui.
export const toPublicOrder = (order: OrderDetails, viewer: AuthUser): PublicOrder => {
    const isOwner = order.userId === viewer.id
    return {
        id: order.id,
        status: order.status,
        paymentMethod: order.paymentMethod,
        changeFor: order.changeForCents === null ? null : toReais(order.changeForCents),
        subtotal: toReais(order.subtotalCents),
        deliveryFee: toReais(order.deliveryFeeCents),
        total: toReais(order.totalCents),
        paidAt: order.paidAt,
        items: order.items.map((item) => ({
            productId: item.productId,
            name: item.name,
            image: item.image,
            unit: item.unit,
            price: toReais(item.priceCents),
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
        deliveryCode: isOwner && !FINAL_STATUSES.includes(order.status) ? order.deliveryCode : null,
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

export const toPublicQuote = (cart: PricedCart): PublicQuote => ({
    items: cart.lines.map(({ product, quantity }) => ({
        productId: product.id,
        name: product.name,
        image: product.image,
        unit: product.unit,
        price: toReais(product.priceCents),
        quantity,
        total: toReais(product.priceCents * quantity),
        stock: product.stock,
    })),
    subtotal: toReais(cart.subtotalCents),
    deliveryFee: toReais(cart.deliveryFeeCents),
    total: toReais(cart.totalCents),
    freeDeliveryAbove: toReais(cart.freeDeliveryAboveCents),
})

import { PaymentStatus } from '../enums/OrderStatus.js'
import type { OrderDetails } from '../repositories/OrderRepository.js'
import type { MailService, OrderMail, OrderMailKind, OrderUpdateMail } from './MailService.js'

export interface OrderNotifierDeps {
    mail: MailService
    // endereço do site, para o link "acompanhar pedido"
    appUrl: string
    log?: (message: string, error?: unknown) => void
}

export interface CancelNotice {
    by: 'store' | 'customer'
    reason: string
}

// Avisa o cliente por e-mail nos momentos principais do pedido.
// Não espera o envio: a resposta da API não fica presa ao provedor, e uma
// falha no e-mail só vai para o log (o pedido já mudou e continua valendo).
export class OrderNotifier {
    private readonly log: (message: string, error?: unknown) => void

    constructor(private readonly deps: OrderNotifierDeps) {
        this.log = deps.log ?? ((message, error) => console.error(message, error))
    }

    // a loja passou a ver o pedido: na entrega, ao ser feito; online, ao ser pago
    received(order: OrderDetails): void {
        this.send('received', order)
    }

    outForDelivery(order: OrderDetails): void {
        this.send('out_for_delivery', order)
    }

    // só para pedidos que a loja chegou a ver (Pix vencido ou cartão recusado não)
    cancelled(order: OrderDetails, notice: CancelNotice): void {
        this.send('cancelled', order, notice)
    }

    private send(kind: OrderMailKind, order: OrderDetails, notice?: CancelNotice): void {
        let mail: OrderUpdateMail
        try {
            mail = { kind, to: { name: order.user.name, email: order.user.email }, order: this.snapshot(kind, order, notice) }
        } catch (error) {
            this.log(`[mail] Não foi possível montar o aviso "${kind}" do pedido ${order.id}`, error)
            return
        }
        this.deps.mail
            .sendOrderUpdate(mail)
            .catch((error: unknown) => this.log(`[mail] Falha ao enviar o aviso "${kind}" do pedido ${order.id}`, error))
    }

    private snapshot(kind: OrderMailKind, order: OrderDetails, notice?: CancelNotice): OrderMail {
        return {
            number: `#${order.id.slice(-6).toUpperCase()}`,
            url: `${this.deps.appUrl}/orders/${order.id}`,
            items: order.items.map((item) => ({
                name: item.name,
                unit: item.unit,
                quantity: item.quantity,
                totalCents: item.priceCents * item.quantity,
            })),
            subtotalCents: order.subtotalCents,
            deliveryFeeCents: order.deliveryFeeCents,
            totalCents: order.totalCents,
            paymentMethod: order.paymentMethod,
            changeForCents: order.changeForCents,
            address: `${order.shippingAddress} - ${order.shippingCity}/${order.shippingState}`,
            deliveryCode: kind === 'out_for_delivery' ? order.deliveryCode : null,
            partnerName: order.deliveryPartner?.user.name ?? null,
            cancelledBy: notice?.by ?? null,
            cancelReason: notice?.by === 'store' && notice.reason !== '' ? notice.reason : null,
            refund: kind === 'cancelled' ? refundState(order.payment?.status) : null,
        }
    }
}

function refundState(status: PaymentStatus | undefined): OrderMail['refund'] {
    if (status === PaymentStatus.REFUNDED) return 'done'
    // estorno que falhou (a loja tenta de novo) ou que ainda não foi pedido
    if (status === PaymentStatus.REFUND_FAILED || status === PaymentStatus.APPROVED) return 'pending'
    return null
}

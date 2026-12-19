import { PaymentStatus } from '../enums/OrderStatus.js'
import { UserRole } from '../enums/UserRole.js'
import type { OrderDetails } from '../repositories/OrderRepository.js'
import type { UserRepository } from '../repositories/UserRepository.js'
import type { MailRecipient, MailService, OrderMail, OrderMailKind, OrderUpdateMail } from './MailService.js'

// quantas contas recebem o aviso de pedido novo, no máximo
const MAX_STORE_RECIPIENTS = 50

export interface OrderNotifierDeps {
    mail: MailService
    // quem cuida da loja recebe o aviso de pedido novo; sem users, só o cliente é avisado
    users?: UserRepository
    // endereço do site, para o link "acompanhar pedido"
    appUrl: string
    // true: só devolve depois do envio (serverless, onde a função congela após a resposta)
    waitForDelivery?: boolean
    log?: (message: string, error?: unknown) => void
}

export interface CancelNotice {
    by: 'store' | 'customer'
    reason: string
}

// Avisa o cliente por e-mail nos momentos principais do pedido e, quando a loja
// passa a ver um pedido, quem cuida dela (os lojistas; sem lojista, os ADMINs).
// Uma falha no e-mail só vai para o log (o pedido já mudou e continua valendo):
// a Promise devolvida nunca falha. Num servidor comum não espera o envio, para a
// resposta não ficar presa ao provedor; com waitForDelivery, espera.
export class OrderNotifier {
    private readonly log: (message: string, error?: unknown) => void

    constructor(private readonly deps: OrderNotifierDeps) {
        this.log = deps.log ?? ((message, error) => console.error(message, error))
    }

    // a loja passou a ver o pedido: na entrega, ao ser feito; online, ao ser pago
    async received(order: OrderDetails): Promise<void> {
        await Promise.all([this.send('received', order), this.notifyStore(order)])
    }

    outForDelivery(order: OrderDetails): Promise<void> {
        return this.send('out_for_delivery', order)
    }

    // só para pedidos que a loja chegou a ver (Pix vencido ou cartão recusado não)
    cancelled(order: OrderDetails, notice: CancelNotice): Promise<void> {
        return this.send('cancelled', order, notice)
    }

    private send(kind: OrderMailKind, order: OrderDetails, notice?: CancelNotice): Promise<void> {
        const to = { name: order.user.name, email: order.user.email }
        return this.deliver(kind, order, async () => ({ to: [to], url: `${this.deps.appUrl}/orders/${order.id}` }), notice)
    }

    // "Pedido novo" para os lojistas ativos da loja; loja sem lojista (a da
    // plataforma) avisa os ADMINs ativos
    private notifyStore(order: OrderDetails): Promise<void> {
        const users = this.deps.users
        if (!users) return Promise.resolve()
        return this.deliver('new_order', order, async () => {
            const page = { isActive: true, skip: 0, take: MAX_STORE_RECIPIENTS }
            const managers = await users.list({ ...page, role: UserRole.LOJISTA, storeId: order.storeId })
            // o lojista abre o painel dele; o ADMIN, o painel da plataforma
            const [recipients, panel] =
                managers.items.length > 0
                    ? [managers.items, '/painel/orders']
                    : [(await users.list({ ...page, role: UserRole.ADMIN })).items, '/admin/orders']
            return {
                to: recipients.map((user) => ({ name: user.name, email: user.email })),
                url: `${this.deps.appUrl}${panel}`,
            }
        })
    }

    private async deliver(
        kind: OrderMailKind,
        order: OrderDetails,
        recipients: () => Promise<{ to: MailRecipient[]; url: string }>,
        notice?: CancelNotice
    ): Promise<void> {
        const delivery = recipients()
            .then(({ to: list, url }) => {
                let snapshot: OrderMail
                try {
                    snapshot = this.snapshot(kind, order, url, notice)
                } catch (error) {
                    this.log(`[mail] Não foi possível montar o aviso "${kind}" do pedido ${order.id}`, error)
                    return []
                }
                return Promise.all(
                    list.map((to) =>
                        this.deps.mail
                            .sendOrderUpdate({ kind, to, order: snapshot } satisfies OrderUpdateMail)
                            .catch((error: unknown) =>
                                this.log(`[mail] Falha ao enviar o aviso "${kind}" do pedido ${order.id}`, error)
                            )
                    )
                )
            })
            .then(() => undefined)
            .catch((error: unknown) => this.log(`[mail] Não foi possível avisar sobre o pedido ${order.id} ("${kind}")`, error))
        if (this.deps.waitForDelivery) await delivery
    }

    // url: o acompanhamento (cliente) ou a lista de pedidos do painel (loja)
    private snapshot(kind: OrderMailKind, order: OrderDetails, url: string, notice?: CancelNotice): OrderMail {
        return {
            number: `#${order.id.slice(-6).toUpperCase()}`,
            url,
            store: { name: order.store.name, phone: order.store.phone },
            customerName: order.user.name,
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

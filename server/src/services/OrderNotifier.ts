import { PaymentMethod, PaymentStatus } from '../enums/OrderStatus.js'
import { UserRole } from '../enums/UserRole.js'
import type { OrderDetails } from '../repositories/OrderRepository.js'
import type { UserRepository } from '../repositories/UserRepository.js'
import type { UserWithProfile } from '../types/auth.js'
import { formatReais } from '../utils/pricing.js'
import { describeOptions } from '../utils/productOptions.js'
import type { MailRecipient, MailService, OrderMail, OrderMailKind, OrderUpdateMail } from './MailService.js'
import type { PushMessage } from './PushSender.js'

// quantas contas recebem o aviso de pedido novo, no máximo
const MAX_STORE_RECIPIENTS = 50

export interface OrderNotifierDeps {
    mail: MailService
    // quem cuida da loja recebe o aviso de pedido novo; sem users, só o cliente é avisado
    users?: UserRepository
    // notificação no aparelho de quem recebe o aviso de pedido novo (se ativou)
    push?: { sendToUsers(userIds: readonly string[], message: PushMessage): Promise<void> }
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
    // plataforma) avisa os ADMINs ativos. Vai por e-mail e, nos aparelhos que
    // ativaram as notificações, por push.
    private notifyStore(order: OrderDetails): Promise<void> {
        const users = this.deps.users
        if (!users) return Promise.resolve()
        const recipients = this.storeRecipients(users, order)
        const mail = this.deliver('new_order', order, async () => {
            const { users: list, panel } = await recipients
            return {
                to: list.map((user) => ({ name: user.name, email: user.email })),
                url: `${this.deps.appUrl}${panel}`,
            }
        })
        return Promise.all([mail, this.pushNewOrder(order, recipients)]).then(() => undefined)
    }

    private async storeRecipients(
        users: UserRepository,
        order: OrderDetails
    ): Promise<{ users: UserWithProfile[]; panel: string }> {
        const page = { isActive: true, skip: 0, take: MAX_STORE_RECIPIENTS }
        const managers = await users.list({ ...page, role: UserRole.LOJISTA, storeId: order.storeId })
        // o lojista abre o painel dele; o ADMIN, o painel da plataforma
        if (managers.items.length > 0) return { users: managers.items, panel: '/painel/orders' }
        return { users: (await users.list({ ...page, role: UserRole.ADMIN })).items, panel: '/admin/orders' }
    }

    private async pushNewOrder(order: OrderDetails, recipients: Promise<{ users: UserWithProfile[]; panel: string }>) {
        const push = this.deps.push
        if (!push) return
        const delivery = recipients
            .then(({ users, panel }) => push.sendToUsers(users.map((user) => user.id), newOrderPush(order, panel)))
            .catch((error: unknown) => this.log(`[push] Não foi possível avisar a loja do pedido ${order.id}`, error))
        if (this.deps.waitForDelivery) await delivery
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
                options: describeOptions(item.options),
                quantity: item.quantity,
                totalCents: item.priceCents * item.quantity,
            })),
            subtotalCents: order.subtotalCents,
            deliveryFeeCents: order.deliveryFeeCents,
            platformFeeCents: order.platformFeeCents,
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

// curta, para caber na notificação do celular: o primeiro nome do cliente, o
// total e, para o ADMIN (que pode cuidar de várias lojas), a loja
export function newOrderPush(order: OrderDetails, panel: string): PushMessage {
    const firstName = order.user.name.trim().split(/\s+/)[0] ?? ''
    const parts = [firstName, `R$ ${formatReais(order.totalCents)}`, PAYMENT_SHORT[order.paymentMethod]]
    if (panel === '/admin/orders') parts.push(order.store.name)
    return {
        title: `Pedido novo #${order.id.slice(-6).toUpperCase()}`,
        body: parts.filter((part) => part !== '').join(' · '),
        url: panel,
        tag: `order-${order.id}`,
    }
}

const PAYMENT_SHORT: Record<PaymentMethod, string> = {
    [PaymentMethod.PIX]: 'Pix pago',
    [PaymentMethod.CARD_ONLINE]: 'Cartão pago',
    [PaymentMethod.CASH]: 'Dinheiro na entrega',
    [PaymentMethod.CARD_ON_DELIVERY]: 'Cartão na entrega',
}

function refundState(status: PaymentStatus | undefined): OrderMail['refund'] {
    if (status === PaymentStatus.REFUNDED) return 'done'
    // estorno que falhou (a loja tenta de novo) ou que ainda não foi pedido
    if (status === PaymentStatus.REFUND_FAILED || status === PaymentStatus.APPROVED) return 'pending'
    return null
}

import type { PaymentsConfig } from '../config/env.js'
import { OrderStatus, PaymentMethod, PaymentStatus } from '../enums/OrderStatus.js'
import { Errors } from '../errors/AppError.js'
import type { OrderDetails, OrderRepository, PaymentUpdate, StatusChange } from '../repositories/OrderRepository.js'
import {
    GatewayError,
    outcomeOf,
    type GatewayOrder,
    type GatewayPaymentMethod,
    type NewGatewayOrder,
    type PaymentGateway,
} from '../types/payment.js'
import type { Clock } from '../utils/clock.js'
import { CHARGE_UNCONFIRMED, rejectionMessage } from '../utils/paymentMessages.js'
import type { OrderNotifier } from './OrderNotifier.js'
import { isValidWebhookSignature } from '../utils/webhookSignature.js'
import { UUID_PATTERN } from '../validators/rules.js'
import type { CardPaymentInput } from '../validators/order.validator.js'

export interface PaymentServiceDeps {
    orders: OrderRepository
    // null: Mercado Pago não configurado (só pagamento na entrega)
    gateway: PaymentGateway | null
    // avisa o cliente quando o pagamento aprovado leva o pedido para a loja
    notifier: OrderNotifier
    config: PaymentsConfig
    clock: Clock
    log?: (message: string, error?: unknown) => void
}

export interface WebhookInput {
    // cabeçalhos x-signature e x-request-id
    signature: string | undefined
    requestId: string | undefined
    // data.id e type da query string
    dataId: string | undefined
    type: string | undefined
}

export interface PublicPaymentConfig {
    enabled: boolean
    // chave pública do Mercado Pago, para o formulário do cartão
    publicKey: string | null
    pixExpirationMinutes: number
    cardMaxInstallments: number
}

// ao abrir o pedido, no máximo uma consulta ao Mercado Pago a cada 5 s
const SYNC_INTERVAL_MS = 5_000
// varredura: consulta de novo um pagamento pendente a cada 5 min (o webhook costuma chegar antes)
const RECHECK_INTERVAL_MS = 5 * 60_000
const SWEEP_BATCH = 50
// Pix vencido: espera 1 min a mais, para um pagamento do último segundo chegar
const EXPIRY_GRACE_MS = 60_000
// pedido que ficou sem cobrança no Mercado Pago (o servidor caiu no meio)
const ORPHAN_AFTER_MS = 10 * 60_000

const PIX_EXPIRED_NOTE = 'Pix não pago no prazo.'

// a aprovação já foi registrada, com ou sem estorno depois
const MONEY_RECORDED: readonly PaymentStatus[] = [
    PaymentStatus.APPROVED,
    PaymentStatus.REFUNDED,
    PaymentStatus.REFUND_FAILED,
]

// Pagamento online pelo Mercado Pago (Orders API). Regras escolhidas pela loja:
// - o pedido online nasce "aguardando pagamento" e só vai para a loja depois de pago;
// - cartão recusado ou Pix vencido cancelam o pedido;
// - pedido pago que é cancelado recebe estorno total automático, mesmo que a
//   aprovação só chegue depois do cancelamento; se o estorno falhar, fica
//   marcado para a loja tentar de novo.
// O estado vem sempre do Mercado Pago (consulta na API), nunca do corpo do webhook.
export class PaymentService {
    private readonly log: (message: string, error?: unknown) => void

    constructor(private readonly deps: PaymentServiceDeps) {
        this.log = deps.log ?? ((message, error) => console.error(message, error))
    }

    get enabled(): boolean {
        return this.deps.gateway !== null && this.deps.config.mercadoPago !== null
    }

    get cardMaxInstallments(): number {
        return this.deps.config.cardMaxInstallments
    }

    // prazo do Pix de um pedido criado agora
    pixExpiresAt(now: Date): Date {
        return new Date(now.getTime() + this.deps.config.pixExpirationMinutes * 60_000)
    }

    publicConfig(): PublicPaymentConfig {
        return {
            enabled: this.enabled,
            publicKey: this.enabled ? (this.deps.config.mercadoPago?.publicKey ?? null) : null,
            pixExpirationMinutes: this.deps.config.pixExpirationMinutes,
            cardMaxInstallments: this.deps.config.cardMaxInstallments,
        }
    }

    // Cria a cobrança de um pedido recém-gravado (aguardando pagamento). Cartão
    // recusado cancela o pedido e vira 402 com o motivo; falha do Mercado Pago
    // cancela o pedido e vira 503. Sem resposta, o cartão pode ter sido cobrado:
    // o aviso do Mercado Pago chega depois e o valor é estornado (ver apply).
    async start(order: OrderDetails, card: CardPaymentInput | null): Promise<OrderDetails> {
        const method = this.methodFor(order, card)
        let remote: GatewayOrder
        try {
            remote = await this.createWithRetry({
                idempotencyKey: `${order.id}-create`,
                externalReference: order.id,
                amountCents: order.totalCents,
                payer: {
                    email: card?.payerEmail ?? order.user.email,
                    firstName: order.user.name.split(' ')[0],
                    identification: card?.identification ?? undefined,
                },
                method,
            })
        } catch (error) {
            this.log(`Mercado Pago: falha ao criar a cobrança do pedido ${order.id}`, error)
            // sem uma recusa clara, não se sabe se o cartão foi cobrado; no Pix, sem
            // o QR Code na tela, não há o que pagar
            const refused = error instanceof GatewayError && !error.isTransient
            const unconfirmed = card !== null && !refused
            const code = unconfirmed ? CHARGE_UNCONFIRMED : error instanceof GatewayError ? error.code : 'unexpected_error'
            const current = await this.cancelLocally(
                order,
                PaymentStatus.REJECTED,
                code,
                'Não foi possível iniciar o pagamento.'
            )
            // o aviso do Mercado Pago chegou antes: foi pago e já está com a loja
            if (current.payment?.status === PaymentStatus.APPROVED) return current
            if (unconfirmed) throw Errors.paymentUnavailable(rejectionMessage(code))
            // o Mercado Pago recusou os dados do cartão (ex.: token vencido)
            if (card && refused && error.status !== 401) {
                throw Errors.paymentRejected(rejectionMessage(code), order.id)
            }
            throw Errors.paymentUnavailable()
        }

        const now = this.deps.clock()
        let current = await this.deps.orders.updatePayment(order.id, {
            providerOrderId: remote.id,
            providerPaymentId: remote.paymentId,
            statusDetail: remote.statusDetail,
            checkedAt: now,
            ...pixFields(remote),
        })
        current = await this.apply(current, remote)
        if (current.payment?.status === PaymentStatus.REJECTED) {
            throw Errors.paymentRejected(rejectionMessage(current.payment.statusDetail), order.id)
        }
        return current
    }

    // Atualiza um pedido aguardando pagamento com o estado do Mercado Pago.
    // Sem force, respeita o intervalo mínimo entre consultas. Falha na consulta
    // não quebra a leitura: o pedido volta como estava.
    async sync(order: OrderDetails, { force = false } = {}): Promise<OrderDetails> {
        const payment = order.payment
        const gateway = this.deps.gateway
        if (!gateway || !payment || payment.status !== PaymentStatus.PENDING) return order
        if (order.status !== OrderStatus.AWAITING_PAYMENT) return order

        const now = this.deps.clock()
        if (!payment.providerOrderId) {
            // a cobrança nunca chegou a ser criada: cancela depois de um tempo
            if (now.getTime() - order.createdAt.getTime() < ORPHAN_AFTER_MS) return order
            return this.cancelLocally(order, PaymentStatus.REJECTED, 'creation_interrupted', 'Pagamento não iniciado.')
        }
        if (!force && payment.checkedAt && now.getTime() - payment.checkedAt.getTime() < SYNC_INTERVAL_MS) return order

        try {
            return await this.apply(order, await gateway.getOrder(payment.providerOrderId))
        } catch (error) {
            this.log(`Mercado Pago: falha ao consultar o pedido ${order.id}`, error)
            return order
        }
    }

    // Varredura periódica: Pix vencidos e pagamentos pendentes sem consulta recente.
    // Devolve quantos pedidos foram consultados.
    async checkPending(): Promise<number> {
        if (!this.enabled) return 0
        const now = this.deps.clock()
        const orders = await this.deps.orders.listPaymentsToCheck({
            now: new Date(now.getTime() - EXPIRY_GRACE_MS),
            checkedBefore: new Date(now.getTime() - RECHECK_INTERVAL_MS),
            limit: SWEEP_BATCH,
        })
        for (const order of orders) await this.sync(order, { force: true })
        return orders.length
    }

    // Aviso do Mercado Pago. A assinatura é conferida; o estado é consultado na API.
    async handleWebhook(input: WebhookInput): Promise<void> {
        const mercadoPago = this.deps.config.mercadoPago
        const gateway = this.deps.gateway
        if (!mercadoPago || !gateway) throw Errors.notFound('Rota não encontrada.')
        const valid =
            mercadoPago.webhookSecret !== null &&
            isValidWebhookSignature({
                signature: input.signature,
                requestId: input.requestId,
                dataId: input.dataId,
                secret: mercadoPago.webhookSecret,
                nowMs: this.deps.clock().getTime(),
            })
        if (!valid) throw Errors.webhookSignatureInvalid()

        // só interessam avisos de orders (outros tópicos recebem 200 e são ignorados)
        if ((input.type !== 'order' && input.type !== 'orders') || !input.dataId) return

        // erro aqui vira 500 e o Mercado Pago reenvia o aviso mais tarde
        const remote = await gateway.getOrder(input.dataId)
        let order = await this.deps.orders.findByProviderOrderId(remote.id)
        if (!order) {
            // a criação caiu antes de gravar o id da order: acha pelo nosso id
            const candidate = UUID_PATTERN.test(remote.externalReference)
                ? await this.deps.orders.findById(remote.externalReference)
                : null
            if (!candidate?.payment || candidate.payment.providerOrderId) return
            order = await this.deps.orders.updatePayment(candidate.id, {
                providerOrderId: remote.id,
                providerPaymentId: remote.paymentId,
            })
        }
        await this.apply(order, remote)
    }

    // Antes de cancelar um pedido aguardando pagamento: cancela a cobrança no
    // Mercado Pago. Se ela já foi paga, o pedido vira pago e o cancelamento
    // segue com estorno.
    async beforeCancel(order: OrderDetails): Promise<OrderDetails> {
        const payment = order.payment
        const gateway = this.deps.gateway
        if (!gateway || !payment?.providerOrderId || payment.status !== PaymentStatus.PENDING) return order
        try {
            await gateway.cancelOrder(payment.providerOrderId, `${order.id}-cancel`)
            return order
        } catch (error) {
            if (error instanceof GatewayError && error.isTransient) {
                this.log(`Mercado Pago: falha ao cancelar a cobrança do pedido ${order.id}`, error)
                throw Errors.paymentUnavailable('Não foi possível cancelar agora. Tente de novo em instantes.')
            }
            // não dá mais para cancelar: provavelmente foi paga agora
            return this.apply(order, await gateway.getOrder(payment.providerOrderId))
        }
    }

    // Depois do cancelamento: devolve o dinheiro de um pedido já pago
    async afterCancel(order: OrderDetails): Promise<OrderDetails> {
        if (order.status !== OrderStatus.CANCELLED || order.payment?.status !== PaymentStatus.APPROVED) return order
        return this.refund(order)
    }

    // ADMIN: tenta de novo o estorno que falhou
    async retryRefund(order: OrderDetails): Promise<OrderDetails> {
        const status = order.payment?.status
        if (order.status !== OrderStatus.CANCELLED || (status !== PaymentStatus.REFUND_FAILED && status !== PaymentStatus.APPROVED)) {
            throw Errors.invalidOperation('Este pedido não tem estorno pendente.')
        }
        const refunded = await this.refund(order)
        if (refunded.payment?.status !== PaymentStatus.REFUNDED) {
            throw Errors.paymentUnavailable(
                'O Mercado Pago não aceitou o estorno. Tente de novo mais tarde ou faça o estorno no painel do Mercado Pago.'
            )
        }
        return refunded
    }

    private methodFor(order: OrderDetails, card: CardPaymentInput | null): GatewayPaymentMethod {
        if (order.paymentMethod === PaymentMethod.PIX) {
            return { kind: 'pix', expiresInMinutes: this.deps.config.pixExpirationMinutes }
        }
        if (order.paymentMethod === PaymentMethod.CARD_ONLINE && card) {
            return {
                kind: 'card',
                token: card.token,
                paymentMethodId: card.paymentMethodId,
                installments: card.installments,
            }
        }
        throw new Error(`Pedido ${order.id} sem forma de pagamento online`)
    }

    // Uma nova tentativa, com a mesma chave, se o Mercado Pago não respondeu. Se ela
    // também falhar, vale o primeiro erro: a cobrança pode ter sido feita ali.
    private async createWithRetry(input: NewGatewayOrder): Promise<GatewayOrder> {
        const gateway = this.requireGateway()
        try {
            return await gateway.createOrder(input)
        } catch (error) {
            if (!(error instanceof GatewayError) || !error.isTransient) throw error
            try {
                return await gateway.createOrder(input)
            } catch (retryError) {
                this.log(`Mercado Pago: a nova tentativa do pedido ${input.externalReference} falhou`, retryError)
                throw error
            }
        }
    }

    // Leva o estado da order do Mercado Pago para o pedido
    private async apply(order: OrderDetails, remote: GatewayOrder): Promise<OrderDetails> {
        const payment = order.payment
        if (!payment) return order
        const now = this.deps.clock()
        const seen: PaymentUpdate = { statusDetail: remote.statusDetail, checkedAt: now }
        if (remote.paymentId) seen.providerPaymentId = remote.paymentId

        switch (outcomeOf(remote)) {
            case 'approved': {
                if (order.status === OrderStatus.AWAITING_PAYMENT) {
                    const paid = await this.deps.orders.changeStatus({
                        orderId: order.id,
                        expectedPartnerId: order.deliveryPartnerId,
                        from: [OrderStatus.AWAITING_PAYMENT],
                        to: OrderStatus.PENDING,
                        paidAt: now,
                        actorRole: null,
                        note: 'Pagamento aprovado.',
                        payment: { ...seen, status: PaymentStatus.APPROVED },
                    })
                    if (paid) {
                        await this.deps.notifier.received(paid)
                        return paid
                    }
                    // Outra requisição chegou antes: ou já aplicou a aprovação (e avisou),
                    // ou cancelou o pedido, e aí o dinheiro volta.
                    const current = (await this.deps.orders.findById(order.id)) ?? order
                    return this.needsLateRefund(current) ? this.refund(current) : current
                }
                const updated = await this.deps.orders.updatePayment(order.id, seen)
                return this.needsLateRefund(updated) ? this.refund(updated) : updated
            }
            case 'pending': {
                const expiresAt = payment.expiresAt?.getTime()
                if (expiresAt !== undefined && now.getTime() > expiresAt + EXPIRY_GRACE_MS) return this.expire(order)
                return this.deps.orders.updatePayment(order.id, seen)
            }
            case 'failed':
                return this.cancelLocally(
                    order,
                    PaymentStatus.REJECTED,
                    remote.statusDetail,
                    `Pagamento recusado: ${rejectionMessage(remote.statusDetail)}`
                )
            case 'expired':
                return this.cancelLocally(order, PaymentStatus.EXPIRED, remote.statusDetail || 'expired', PIX_EXPIRED_NOTE)
            case 'canceled':
                return this.cancelLocally(
                    order,
                    PaymentStatus.CANCELLED,
                    remote.statusDetail || 'canceled',
                    'Pagamento cancelado no Mercado Pago.'
                )
            case 'refunded':
                if (payment.status === PaymentStatus.REFUNDED) return this.deps.orders.updatePayment(order.id, seen)
                return this.deps.orders.updatePayment(order.id, {
                    ...seen,
                    status: PaymentStatus.REFUNDED,
                    refundedAt: payment.refundedAt ?? now,
                })
        }
    }

    // O Mercado Pago aprovou, mas o pedido já estava cancelado e sem registro do
    // dinheiro: Pix do último segundo, cartão em análise que o cliente cancelou ou
    // cobrança cuja resposta se perdeu. APPROVED fica de fora porque quem cancelou
    // um pedido pago já está estornando (afterCancel).
    private needsLateRefund({ status, payment }: OrderDetails): boolean {
        return status === OrderStatus.CANCELLED && payment !== null && !MONEY_RECORDED.includes(payment.status)
    }

    // Pix vencido: cancela a cobrança e o pedido. Se o Mercado Pago não deixar
    // cancelar (pago no último instante), vale o que ele disser.
    private async expire(order: OrderDetails): Promise<OrderDetails> {
        const providerOrderId = order.payment?.providerOrderId
        const gateway = this.requireGateway()
        if (providerOrderId) {
            try {
                const remote = await gateway.cancelOrder(providerOrderId, `${order.id}-cancel`)
                if (outcomeOf(remote) === 'approved') return this.apply(order, remote)
            } catch (error) {
                if (error instanceof GatewayError && error.isTransient) {
                    // tenta de novo na próxima varredura
                    this.log(`Mercado Pago: falha ao cancelar o Pix vencido do pedido ${order.id}`, error)
                    return order
                }
                const remote = await gateway.getOrder(providerOrderId)
                if (outcomeOf(remote) === 'approved') return this.apply(order, remote)
            }
        }
        return this.cancelLocally(order, PaymentStatus.EXPIRED, 'expired', PIX_EXPIRED_NOTE)
    }

    // Cancela o pedido que aguardava pagamento ou, se ele já mudou, só registra
    // o pagamento
    private async cancelLocally(
        order: OrderDetails,
        status: PaymentStatus,
        statusDetail: string,
        note: string
    ): Promise<OrderDetails> {
        const payment: PaymentUpdate = { status, statusDetail, checkedAt: this.deps.clock() }
        if (order.status === OrderStatus.AWAITING_PAYMENT) {
            return this.changeStatus(order, {
                from: [OrderStatus.AWAITING_PAYMENT],
                to: OrderStatus.CANCELLED,
                actorRole: null,
                note,
                payment,
            })
        }
        if (order.payment?.status !== PaymentStatus.PENDING) return order
        return this.deps.orders.updatePayment(order.id, payment)
    }

    private async refund(order: OrderDetails): Promise<OrderDetails> {
        const providerOrderId = order.payment?.providerOrderId
        if (!providerOrderId) return order
        const now = this.deps.clock()
        try {
            // chave nova a cada tentativa: o Mercado Pago recusa estornar duas vezes
            const remote = await this.requireGateway().refundOrder(providerOrderId, `${order.id}-refund-${now.getTime()}`)
            return this.deps.orders.updatePayment(order.id, {
                status: PaymentStatus.REFUNDED,
                statusDetail: remote.statusDetail || 'refunded',
                refundedAt: now,
                checkedAt: now,
            })
        } catch (error) {
            if (error instanceof GatewayError && error.code === 'order_already_refunded') {
                return this.deps.orders.updatePayment(order.id, {
                    status: PaymentStatus.REFUNDED,
                    statusDetail: 'refunded',
                    refundedAt: now,
                    checkedAt: now,
                })
            }
            this.log(`Mercado Pago: falha ao estornar o pedido ${order.id}`, error)
            const code = error instanceof GatewayError ? error.code : 'unexpected_error'
            return this.deps.orders.updatePayment(order.id, { status: PaymentStatus.REFUND_FAILED, statusDetail: code, checkedAt: now })
        }
    }

    // mudança de etapa condicional; se outra requisição chegou antes, devolve o pedido atual
    private async changeStatus(order: OrderDetails, change: Omit<StatusChange, 'orderId' | 'expectedPartnerId'>) {
        const updated = await this.deps.orders.changeStatus({
            ...change,
            orderId: order.id,
            expectedPartnerId: order.deliveryPartnerId,
        })
        return updated ?? (await this.deps.orders.findById(order.id)) ?? order
    }

    private requireGateway(): PaymentGateway {
        if (!this.deps.gateway) throw Errors.paymentUnavailable('Pagamento online indisponível no momento.')
        return this.deps.gateway
    }
}

const pixFields = ({ pix }: GatewayOrder): PaymentUpdate =>
    pix
        ? { pixQrCode: pix.qrCode, pixQrCodeBase64: pix.qrCodeBase64 || null, pixTicketUrl: pix.ticketUrl || null }
        : {}

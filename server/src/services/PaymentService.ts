import type { PaymentsConfig } from '../config/env.js'
import { OrderStatus, PaymentMethod, PaymentStatus } from '../enums/OrderStatus.js'
import { Errors } from '../errors/AppError.js'
import type { PaymentAccount } from '../generated/prisma/client.js'
import type { OrderDetails, OrderRepository, PaymentUpdate, StatusChange } from '../repositories/OrderRepository.js'
import {
    GatewayError,
    outcomeOf,
    type GatewayPayment,
    type GatewayPaymentMethod,
    type NewGatewayPayment,
    type PaymentGateway,
} from '../types/payment.js'
import type { Clock } from '../utils/clock.js'
import { CHARGE_UNCONFIRMED, rejectionMessage } from '../utils/paymentMessages.js'
import type { OrderNotifier } from './OrderNotifier.js'
import type { PaymentAccountService } from './PaymentAccountService.js'
import { isValidWebhookSignature } from '../utils/webhookSignature.js'
import { UUID_PATTERN } from '../validators/rules.js'
import type { CardPaymentInput } from '../validators/order.validator.js'

export interface PaymentServiceDeps {
    orders: OrderRepository
    // null: Mercado Pago não configurado (só pagamento na entrega)
    gateway: PaymentGateway | null
    // contas das lojas: cada cobrança usa o token da loja que recebe
    accounts: PaymentAccountService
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
    // user_id do corpo: o vendedor. Não entra na assinatura, então só indica em
    // que conta consultar o pagamento
    sellerId: string | undefined
}

export interface PublicPaymentConfig {
    // a loja recebe online: a plataforma está ligada e a loja conectou a conta dela
    enabled: boolean
    // chave pública do Mercado Pago, para o formulário do cartão
    publicKey: string | null
    pixExpirationMinutes: number
    cardMaxInstallments: number
}

// ao abrir o pedido, no máximo uma consulta ao Mercado Pago a cada 5 s
const SYNC_INTERVAL_MS = 5_000
// conferência periódica: consulta de novo um pagamento pendente depois de 5 min (o
// webhook costuma chegar antes)
const RECHECK_INTERVAL_MS = 5 * 60_000
const SWEEP_BATCH = 50
// passado este tempo, os que faltam ficam para a próxima: com o Mercado Pago lento, a
// função do Vercel seria interrompida no meio
const SWEEP_BUDGET_MS = 60_000
// Pix vencido: espera 1 min a mais, para um pagamento do último segundo chegar
const EXPIRY_GRACE_MS = 60_000
// pedido que ficou sem cobrança no Mercado Pago (o servidor caiu no meio)
const ORPHAN_AFTER_MS = 10 * 60_000

// o Mercado Pago aceitou o estorno, mas ainda não terminou
const REFUND_IN_PROCESS = 'refund_in_process'

const PIX_EXPIRED_NOTE = 'Pix não pago no prazo.'

// a aprovação já foi registrada, com ou sem estorno depois
const MONEY_RECORDED: readonly PaymentStatus[] = [
    PaymentStatus.APPROVED,
    PaymentStatus.REFUNDED,
    PaymentStatus.REFUND_FAILED,
]

// Pagamento online pelo Mercado Pago (Payments API), com divisão automática: o
// dinheiro cai na conta da loja, menos a taxa da plataforma, que cai na conta da
// plataforma. O Mercado Pago cobra a tarifa dele da parte da loja. Regras:
// - o pedido online nasce "aguardando pagamento" e só vai para a loja depois de pago;
// - cartão recusado ou Pix vencido cancelam o pedido;
// - pedido pago que é cancelado recebe estorno total automático, mesmo que a
//   aprovação só chegue depois do cancelamento. A loja e a plataforma devolvem
//   cada uma a sua parte; se o estorno falhar (a loja ficou sem saldo, por
//   exemplo), fica marcado para a loja tentar de novo.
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

    // a conta que recebe os pagamentos online da loja; null: só na entrega
    async accountFor(storeId: string): Promise<PaymentAccount | null> {
        return this.enabled ? this.deps.accounts.receiving(storeId) : null
    }

    // sem a loja (página aberta antes desta regra), o checkout só mostra a entrega
    async publicConfig(storeId: string | undefined): Promise<PublicPaymentConfig> {
        const enabled = storeId !== undefined && (await this.accountFor(storeId)) !== null
        return {
            enabled,
            publicKey: enabled ? (this.deps.config.mercadoPago?.publicKey ?? null) : null,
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
        let remote: GatewayPayment
        try {
            remote = await this.createWithRetry(order, {
                idempotencyKey: `${order.id}-create`,
                externalReference: order.id,
                description: `Pedido em ${order.store.name}`,
                amountCents: order.totalCents,
                applicationFeeCents: order.payment?.applicationFeeCents ?? 0,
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
            // o Mercado Pago recusou os dados do cartão (ex.: token vencido); já um
            // problema no acesso à conta da loja não é culpa do cartão
            if (card && refused && !error.isUnauthorized) {
                throw Errors.paymentRejected(rejectionMessage(code), order.id)
            }
            throw Errors.paymentUnavailable()
        }

        const now = this.deps.clock()
        let current = await this.deps.orders.updatePayment(order.id, {
            providerPaymentId: remote.id,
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
        if (!this.enabled || !payment || payment.status !== PaymentStatus.PENDING) return order
        if (order.status !== OrderStatus.AWAITING_PAYMENT) return order

        const now = this.deps.clock()
        if (!payment.providerPaymentId) {
            // a cobrança nunca chegou a ser criada: cancela depois de um tempo
            if (now.getTime() - order.createdAt.getTime() < ORPHAN_AFTER_MS) return order
            return this.cancelLocally(order, PaymentStatus.REJECTED, 'creation_interrupted', 'Pagamento não iniciado.')
        }
        if (!force && payment.checkedAt && now.getTime() - payment.checkedAt.getTime() < SYNC_INTERVAL_MS) return order

        try {
            return await this.apply(order, await this.fetchRemote(order))
        } catch (error) {
            this.log(`Mercado Pago: falha ao consultar o pedido ${order.id}`, error)
            return this.markChecked(order)
        }
    }

    // A consulta falhou: o horário vai para o banco assim mesmo. Sem isso, os pedidos
    // de uma loja que revogou o acesso seriam sempre os primeiros da próxima
    // conferência e, sendo muitos, os das outras lojas nunca teriam vez.
    private async markChecked(order: OrderDetails): Promise<OrderDetails> {
        try {
            return await this.deps.orders.updatePayment(order.id, { checkedAt: this.deps.clock() })
        } catch (error) {
            this.log(`Falha ao gravar a consulta do pedido ${order.id}`, error)
            return order
        }
    }

    // Conferência periódica: Pix vencidos e pagamentos pendentes sem consulta recente,
    // para o que o webhook não avisou. Devolve quantos pedidos foram conferidos.
    async checkPending(): Promise<number> {
        if (!this.enabled) return 0
        const now = this.deps.clock()
        const orders = await this.deps.orders.listPaymentsToCheck({
            now: new Date(now.getTime() - EXPIRY_GRACE_MS),
            checkedBefore: new Date(now.getTime() - RECHECK_INTERVAL_MS),
            limit: SWEEP_BATCH,
        })
        let checked = 0
        for (const order of orders) {
            if (this.deps.clock().getTime() - now.getTime() >= SWEEP_BUDGET_MS) break
            try {
                await this.sync(order, { force: true })
            } catch (error) {
                // um pedido com problema não impede a conferência dos outros
                this.log(`Falha ao conferir o pedido ${order.id}`, error)
            }
            checked++
        }
        return checked
    }

    // Aviso do Mercado Pago. A assinatura é conferida; o estado é consultado na API.
    async handleWebhook(input: WebhookInput): Promise<void> {
        const mercadoPago = this.deps.config.mercadoPago
        if (!mercadoPago || !this.enabled) throw Errors.notFound('Rota não encontrada.')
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

        // só interessam avisos de pagamentos (outros tópicos recebem 200 e são ignorados)
        if (input.type !== 'payment' || !input.dataId) return

        // erro daqui em diante vira 500 e o Mercado Pago reenvia o aviso mais tarde
        const order = await this.deps.orders.findByProviderPaymentId(input.dataId)
        if (order) await this.apply(order, await this.fetchRemote(order))
        else await this.adoptPayment(input.dataId, input.sellerId)
    }

    // Aviso de um pagamento que não está em nenhum pedido: a criação caiu antes de
    // gravar o id. Consulta na conta do vendedor e acha o pedido pelo nosso id.
    private async adoptPayment(paymentId: string, sellerId: string | undefined): Promise<void> {
        const gateway = this.requireGateway()
        const accounts = sellerId ? await this.deps.accounts.listByProviderUserId(sellerId) : []
        for (const account of accounts) {
            let remote: GatewayPayment
            try {
                remote = await this.deps.accounts.withToken(account.id, (token) => gateway.getPayment(token, paymentId))
            } catch (error) {
                if (!(error instanceof GatewayError) || error.isTransient) throw error
                continue
            }
            const order = UUID_PATTERN.test(remote.externalReference)
                ? await this.deps.orders.findById(remote.externalReference)
                : null
            const payment = order?.payment
            // o vendedor escolhe a referência das cobranças que ele mesmo cria: só
            // vale a que saiu daqui, na conta e no valor do pedido
            if (!order || payment?.accountId !== account.id || payment.providerPaymentId) continue
            if (remote.amountCents !== payment.amountCents) continue
            const updated = await this.deps.orders.updatePayment(order.id, { providerPaymentId: remote.id })
            await this.apply(updated, remote)
            return
        }
        this.log(`Mercado Pago: aviso do pagamento ${paymentId}, que não é de nenhum pedido`)
    }

    // Antes de cancelar um pedido aguardando pagamento: cancela a cobrança no
    // Mercado Pago. Se ela já foi paga, o pedido vira pago e o cancelamento
    // segue com estorno.
    async beforeCancel(order: OrderDetails): Promise<OrderDetails> {
        const payment = order.payment
        if (!this.enabled || !payment?.providerPaymentId || payment.status !== PaymentStatus.PENDING) return order
        try {
            const remote = await this.cancelRemote(order)
            return outcomeOf(remote) === 'approved' ? this.apply(order, remote) : order
        } catch (error) {
            this.log(`Mercado Pago: falha ao cancelar a cobrança do pedido ${order.id}`, error)
            throw Errors.paymentUnavailable('Não foi possível cancelar agora. Tente de novo em instantes.')
        }
    }

    // Depois do cancelamento: devolve o dinheiro de um pedido já pago
    async afterCancel(order: OrderDetails): Promise<OrderDetails> {
        if (order.status !== OrderStatus.CANCELLED || order.payment?.status !== PaymentStatus.APPROVED) return order
        return this.refund(order)
    }

    // a loja ou o ADMIN tenta de novo o estorno que falhou
    async retryRefund(order: OrderDetails): Promise<OrderDetails> {
        const status = order.payment?.status
        if (order.status !== OrderStatus.CANCELLED || (status !== PaymentStatus.REFUND_FAILED && status !== PaymentStatus.APPROVED)) {
            throw Errors.invalidOperation('Este pedido não tem estorno pendente.')
        }
        const refunded = await this.refund(order)
        if (refunded.payment?.status !== PaymentStatus.REFUNDED) {
            throw Errors.paymentUnavailable(
                refunded.payment?.statusDetail === REFUND_IN_PROCESS
                    ? 'O Mercado Pago ainda está processando o estorno. Confira de novo mais tarde.'
                    : 'O Mercado Pago não aceitou o estorno. Confira se a conta da loja tem saldo e tente de novo, ou estorne pelo aplicativo do Mercado Pago.'
            )
        }
        return refunded
    }

    private methodFor(order: OrderDetails, card: CardPaymentInput | null): GatewayPaymentMethod {
        if (order.paymentMethod === PaymentMethod.PIX) {
            // a folga cobre o tempo da chamada: o Mercado Pago recusa prazo abaixo de 30 min
            const expiresAt = this.pixExpiresAt(new Date(this.deps.clock().getTime() + EXPIRY_GRACE_MS))
            return { kind: 'pix', expiresAt }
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
    private async createWithRetry(order: OrderDetails, input: NewGatewayPayment): Promise<GatewayPayment> {
        const create = () => this.withSeller(order, (gateway, token) => gateway.createPayment(token, input))
        try {
            return await create()
        } catch (error) {
            if (!(error instanceof GatewayError) || !error.isTransient) throw error
            try {
                return await create()
            } catch (retryError) {
                this.log(`Mercado Pago: a nova tentativa do pedido ${input.externalReference} falhou`, retryError)
                throw error
            }
        }
    }

    // chamada ao Mercado Pago com o token da loja que recebe este pedido
    private withSeller<T>(
        { id, payment }: OrderDetails,
        call: (gateway: PaymentGateway, sellerToken: string) => Promise<T>
    ): Promise<T> {
        const gateway = this.requireGateway()
        if (!payment?.accountId) throw new GatewayError(`Pedido ${id} sem a conta da loja`, 401, 'account_not_found')
        return this.deps.accounts.withToken(payment.accountId, (token) => call(gateway, token))
    }

    private fetchRemote(order: OrderDetails): Promise<GatewayPayment> {
        return this.withSeller(order, (gateway, token) => gateway.getPayment(token, paymentIdOf(order)))
    }

    // Cancela a cobrança. Se não der mais (provavelmente foi paga agora), devolve
    // como ela está no Mercado Pago.
    private async cancelRemote(order: OrderDetails): Promise<GatewayPayment> {
        try {
            return await this.withSeller(order, (gateway, token) =>
                gateway.cancelPayment(token, paymentIdOf(order), `${order.id}-cancel`)
            )
        } catch (error) {
            if (!(error instanceof GatewayError) || error.isTransient || error.isUnauthorized) throw error
            return this.fetchRemote(order)
        }
    }

    // Leva o estado do pagamento no Mercado Pago para o pedido
    private async apply(order: OrderDetails, remote: GatewayPayment): Promise<OrderDetails> {
        const payment = order.payment
        if (!payment) return order
        const now = this.deps.clock()
        const seen: PaymentUpdate = { statusDetail: remote.statusDetail, checkedAt: now }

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
                const expiresAt = payment.status === PaymentStatus.PENDING ? payment.expiresAt?.getTime() : undefined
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
            case 'refunded': {
                if (payment.status === PaymentStatus.REFUNDED) return this.deps.orders.updatePayment(order.id, seen)
                const refunded: PaymentUpdate = { ...seen, status: PaymentStatus.REFUNDED, refundedAt: now }
                if (order.status !== OrderStatus.AWAITING_PAYMENT) {
                    return this.deps.orders.updatePayment(order.id, refunded)
                }
                // pago e devolvido antes de o pedido chegar à loja
                return this.changeStatus(order, {
                    from: [OrderStatus.AWAITING_PAYMENT],
                    to: OrderStatus.CANCELLED,
                    actorRole: null,
                    note: 'Pagamento devolvido no Mercado Pago.',
                    payment: refunded,
                })
            }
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
        if (order.payment?.providerPaymentId) {
            const remote = await this.cancelRemote(order)
            if (outcomeOf(remote) === 'approved') return this.apply(order, remote)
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
        if (!order.payment?.providerPaymentId) return order
        const now = this.deps.clock()
        const refunded: PaymentUpdate = {
            status: PaymentStatus.REFUNDED,
            statusDetail: 'refunded',
            refundedAt: now,
            checkedAt: now,
        }
        const pending = (statusDetail: string): PaymentUpdate => ({
            status: PaymentStatus.REFUND_FAILED,
            statusDetail,
            checkedAt: now,
        })
        let update: PaymentUpdate
        try {
            // chave nova a cada tentativa: o Mercado Pago recusa estornar duas vezes
            const key = `${order.id}-refund-${now.getTime()}`
            const outcome = await this.withSeller(order, (gateway, token) =>
                gateway.refundPayment(token, paymentIdOf(order), key)
            )
            // em processamento: o aviso do Mercado Pago confirma quando terminar
            update = outcome === 'refunded' ? refunded : pending(REFUND_IN_PROCESS)
        } catch (error) {
            this.log(`Mercado Pago: falha ao estornar o pedido ${order.id}`, error)
            if (await this.isRefunded(order)) update = refunded
            else update = pending(error instanceof GatewayError ? error.code : 'unexpected_error')
        }
        return this.deps.orders.updatePayment(order.id, update)
    }

    // o estorno já tinha sido feito: pela loja, no aplicativo do Mercado Pago, ou
    // por uma tentativa cuja resposta se perdeu
    private async isRefunded(order: OrderDetails): Promise<boolean> {
        try {
            return outcomeOf(await this.fetchRemote(order)) === 'refunded'
        } catch {
            return false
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

const paymentIdOf = ({ id, payment }: OrderDetails): string => {
    if (!payment?.providerPaymentId) throw new Error(`Pedido ${id} sem cobrança no Mercado Pago`)
    return payment.providerPaymentId
}

const pixFields = ({ pix }: GatewayPayment): PaymentUpdate =>
    pix
        ? { pixQrCode: pix.qrCode, pixQrCodeBase64: pix.qrCodeBase64 || null, pixTicketUrl: pix.ticketUrl || null }
        : {}

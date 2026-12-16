import {
    GatewayError,
    type GatewayOrder,
    type NewGatewayOrder,
    type PaymentGateway,
} from '../../src/types/payment.js'

type Action = 'get' | 'cancel' | 'refund'

// Mercado Pago falso: guarda as orders em memória e segue as regras da Orders
// API que a loja usa (cancelar só o que não foi pago, estornar só o que foi).
export class FakePaymentGateway implements PaymentGateway {
    readonly created: NewGatewayOrder[] = []
    readonly calls: string[] = []
    private readonly orders = new Map<string, GatewayOrder>()
    private readonly byIdempotencyKey = new Map<string, string>()
    private sequence = 0
    // resultado da próxima criação: estado da order ou um erro
    private nextCreate: { status: string; statusDetail: string } | GatewayError | undefined
    private readonly nextFailure = new Map<Action, GatewayError>()

    willCreate(outcome: { status: string; statusDetail: string } | GatewayError): void {
        this.nextCreate = outcome
    }

    // a próxima chamada desta ação falha
    willFail(action: Action, error: GatewayError): void {
        this.nextFailure.set(action, error)
    }

    // como se o cliente pagasse o Pix
    pay(id: string): void {
        this.set(id, 'processed', 'accredited')
    }

    set(id: string, status: string, statusDetail: string): void {
        this.orders.set(id, { ...this.get(id), status, statusDetail })
    }

    get(id: string): GatewayOrder {
        const order = this.orders.get(id)
        if (!order) throw new Error(`order ${id} não existe no Mercado Pago falso`)
        return { ...order }
    }

    lastOrderId(): string {
        const id = `ORD${String(this.sequence).padStart(6, '0')}`
        if (!this.orders.has(id)) throw new Error('nenhuma order criada')
        return id
    }

    async createOrder(input: NewGatewayOrder): Promise<GatewayOrder> {
        this.calls.push('create')
        this.created.push(input)
        const outcome = this.nextCreate
        this.nextCreate = undefined
        if (outcome instanceof GatewayError) throw outcome

        // mesma chave, mesma order (como a X-Idempotency-Key)
        const repeated = this.byIdempotencyKey.get(input.idempotencyKey)
        if (repeated) return this.get(repeated)

        const isPix = input.method.kind === 'pix'
        const id = `ORD${String(++this.sequence).padStart(6, '0')}`
        this.orders.set(id, {
            id,
            status: outcome?.status ?? (isPix ? 'action_required' : 'processed'),
            statusDetail: outcome?.statusDetail ?? (isPix ? 'waiting_transfer' : 'accredited'),
            externalReference: input.externalReference,
            paymentId: `PAY${String(this.sequence).padStart(6, '0')}`,
            pix: isPix
                ? { qrCode: `00020126PIX${id}`, qrCodeBase64: 'iVBORw0KGgo=', ticketUrl: `https://mp.test/${id}` }
                : null,
        })
        this.byIdempotencyKey.set(input.idempotencyKey, id)
        return this.get(id)
    }

    async getOrder(id: string): Promise<GatewayOrder> {
        this.calls.push(`get:${id}`)
        this.failIfAsked('get')
        if (!this.orders.has(id)) throw new GatewayError('não encontrada', 404, 'order_not_found')
        return this.get(id)
    }

    async cancelOrder(id: string): Promise<GatewayOrder> {
        this.calls.push(`cancel:${id}`)
        this.failIfAsked('cancel')
        const order = this.get(id)
        if (order.status === 'canceled') throw new GatewayError('já cancelada', 409, 'order_already_canceled')
        if (order.status !== 'action_required' && order.status !== 'created') {
            throw new GatewayError('não dá para cancelar', 409, 'cannot_cancel_order')
        }
        this.set(id, 'canceled', 'canceled_transaction')
        return this.get(id)
    }

    async refundOrder(id: string): Promise<GatewayOrder> {
        this.calls.push(`refund:${id}`)
        this.failIfAsked('refund')
        const order = this.get(id)
        if (order.statusDetail === 'refunded') throw new GatewayError('já estornada', 409, 'order_already_refunded')
        if (order.status !== 'processed') throw new GatewayError('não dá para estornar', 409, 'cannot_refund_order')
        this.set(id, 'processed', 'refunded')
        return this.get(id)
    }

    private failIfAsked(action: Action): void {
        const error = this.nextFailure.get(action)
        if (!error) return
        this.nextFailure.delete(action)
        throw error
    }
}

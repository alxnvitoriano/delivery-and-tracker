import type { MercadoPagoConfig } from '../config/env.js'
import {
    GatewayError,
    type GatewayOrder,
    type GatewayPaymentMethod,
    type NewGatewayOrder,
    type PaymentGateway,
} from '../types/payment.js'

// o webhook do Mercado Pago espera resposta em até 22 s; sobra folga para o banco
const REQUEST_TIMEOUT_MS = 15_000

type Json = Record<string, unknown>

// Orders API do Mercado Pago (Checkout Transparente), sem o SDK: fetch direto.
// https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/create-order/post
export class MercadoPagoGateway implements PaymentGateway {
    constructor(private readonly config: Pick<MercadoPagoConfig, 'accessToken' | 'apiUrl'>) {}

    async createOrder({ idempotencyKey, externalReference, amountCents, payer, method }: NewGatewayOrder) {
        const amount = toAmount(amountCents)
        const body = {
            type: 'online',
            processing_mode: 'automatic',
            external_reference: externalReference,
            total_amount: amount,
            payer: {
                email: payer.email,
                ...(payer.firstName ? { first_name: payer.firstName } : {}),
                ...(payer.identification ? { identification: payer.identification } : {}),
            },
            transactions: { payments: [{ amount, ...paymentFields(method) }] },
        }
        return toGatewayOrder(await this.send('POST', '/v1/orders', { body, idempotencyKey }))
    }

    async getOrder(id: string) {
        return toGatewayOrder(await this.send('GET', `/v1/orders/${encodeURIComponent(id)}`))
    }

    async cancelOrder(id: string, idempotencyKey: string) {
        return toGatewayOrder(await this.send('POST', `/v1/orders/${encodeURIComponent(id)}/cancel`, { idempotencyKey }))
    }

    // sem valor no corpo: estorno total
    async refundOrder(id: string, idempotencyKey: string) {
        return toGatewayOrder(await this.send('POST', `/v1/orders/${encodeURIComponent(id)}/refund`, { idempotencyKey }))
    }

    private async send(
        method: 'GET' | 'POST',
        path: string,
        { body, idempotencyKey }: { body?: unknown; idempotencyKey?: string } = {}
    ): Promise<Json> {
        const headers: Record<string, string> = { Authorization: `Bearer ${this.config.accessToken}` }
        if (body !== undefined) headers['Content-Type'] = 'application/json'
        if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey

        let res: Response
        try {
            res = await fetch(`${this.config.apiUrl}${path}`, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            })
        } catch (error) {
            throw new GatewayError(`Mercado Pago sem resposta: ${(error as Error).message}`, 0, 'network_error')
        }

        const raw = await res.text()
        let json: unknown = null
        try {
            json = raw ? JSON.parse(raw) : null
        } catch {
            // corpo que não é JSON: tratado como erro abaixo
        }
        // Um cartão recusado volta como erro HTTP (402) trazendo a order com status
        // failed, em data: { errors, data: order }. Com a order no corpo, quem
        // chamou decide pelo status dela.
        if (isObject(json) && (res.ok || isOrder(json))) return json
        if (isObject(json) && isObject(json.data) && isOrder(json.data)) return json.data
        throw new GatewayError(
            `Mercado Pago respondeu ${res.status} em ${method} ${path}`,
            res.status,
            errorCode(json) ?? `http_${res.status}`
        )
    }
}

function paymentFields(method: GatewayPaymentMethod) {
    if (method.kind === 'pix') {
        // duração ISO 8601 (PT30M)
        return { payment_method: { id: 'pix', type: 'bank_transfer' }, expiration_time: `PT${method.expiresInMinutes}M` }
    }
    return {
        payment_method: {
            id: method.paymentMethodId,
            type: 'credit_card',
            token: method.token,
            installments: method.installments,
        },
    }
}

// a API usa valores em texto com duas casas ("50.00")
const toAmount = (cents: number): string => (cents / 100).toFixed(2)

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

const isOrder = (json: Json): boolean => typeof json.id === 'string' && typeof json.status === 'string'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

function errorCode(json: unknown): string | undefined {
    if (!isObject(json)) return undefined
    const first = Array.isArray(json.errors) ? json.errors[0] : undefined
    if (isObject(first) && text(first.code)) return text(first.code)
    return text(json.code) || text(json.error) || undefined
}

export function toGatewayOrder(json: Json): GatewayOrder {
    if (!isOrder(json)) throw new GatewayError('Resposta do Mercado Pago sem a order', 502, 'invalid_response')
    const transactions = isObject(json.transactions) ? json.transactions : {}
    const payments = Array.isArray(transactions.payments) ? transactions.payments : []
    const payment = isObject(payments[0]) ? payments[0] : {}
    const method = isObject(payment.payment_method) ? payment.payment_method : {}
    const qrCode = text(method.qr_code)
    return {
        id: text(json.id),
        status: text(json.status),
        // order recusada diz só "failed"; o motivo (rejected_by_issuer...) está no pagamento
        statusDetail:
            text(json.status) === 'failed' && text(payment.status_detail)
                ? text(payment.status_detail)
                : text(json.status_detail),
        externalReference: text(json.external_reference),
        paymentId: text(payment.id) || null,
        pix: qrCode ? { qrCode, qrCodeBase64: text(method.qr_code_base64), ticketUrl: text(method.ticket_url) } : null,
    }
}

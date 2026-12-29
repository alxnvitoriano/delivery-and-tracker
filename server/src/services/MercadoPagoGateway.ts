import {
    GatewayError,
    type GatewayPayment,
    type GatewayPaymentMethod,
    type NewGatewayPayment,
    type PaymentGateway,
    type RefundOutcome,
} from '../types/payment.js'
import { isObject, text, type Json, type MercadoPagoClient } from './MercadoPagoClient.js'

// Payments API do Mercado Pago (Checkout Transparente) com divisão 1:1: a
// cobrança é criada com o token da loja, e application_fee vai para a conta da
// plataforma. A Orders API, mais nova, ainda não tem a divisão documentada.
// https://www.mercadopago.com.br/developers/pt/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace
export class MercadoPagoGateway implements PaymentGateway {
    constructor(private readonly client: MercadoPagoClient) {}

    async createPayment(sellerToken: string, input: NewGatewayPayment) {
        const { payer } = input
        const body = {
            transaction_amount: toAmount(input.amountCents),
            application_fee: toAmount(input.applicationFeeCents),
            description: input.description,
            external_reference: input.externalReference,
            payer: {
                email: payer.email,
                ...(payer.firstName ? { first_name: payer.firstName } : {}),
                ...(payer.identification ? { identification: payer.identification } : {}),
            },
            ...paymentFields(input.method),
        }
        return toGatewayPayment(
            await this.client.send('POST', '/v1/payments', {
                body,
                accessToken: sellerToken,
                idempotencyKey: input.idempotencyKey,
            })
        )
    }

    async getPayment(sellerToken: string, id: string) {
        return toGatewayPayment(await this.client.send('GET', paymentPath(id), { accessToken: sellerToken }))
    }

    async cancelPayment(sellerToken: string, id: string, idempotencyKey: string) {
        const body = { status: 'cancelled' }
        return toGatewayPayment(
            await this.client.send('PUT', paymentPath(id), { body, accessToken: sellerToken, idempotencyKey })
        )
    }

    async refundPayment(sellerToken: string, id: string, idempotencyKey: string): Promise<RefundOutcome> {
        // sem valor no corpo: estorno total
        const refund = await this.client.send('POST', `${paymentPath(id)}/refunds`, {
            body: {},
            accessToken: sellerToken,
            idempotencyKey,
        })
        const status = text(refund.status)
        if (status === 'approved') return 'refunded'
        if (status === 'in_process' || status === 'authorized') return 'processing'
        throw new GatewayError(`Mercado Pago recusou o estorno do pagamento ${id}`, 422, `refund_${status || 'unknown'}`)
    }
}

const paymentPath = (id: string): string => `/v1/payments/${encodeURIComponent(id)}`

function paymentFields(method: GatewayPaymentMethod) {
    if (method.kind === 'pix') {
        return {
            payment_method_id: 'pix',
            // a API pede o fuso como deslocamento (-03:00), não como "Z"
            date_of_expiration: method.expiresAt.toISOString().replace('Z', '+00:00'),
        }
    }
    return { payment_method_id: method.paymentMethodId, token: method.token, installments: method.installments }
}

// a API usa valores em reais, como número (18.79)
const toAmount = (cents: number): number => Number((cents / 100).toFixed(2))

export function toGatewayPayment(json: Json): GatewayPayment {
    const id = text(json.id)
    const status = text(json.status)
    if (!id || !status) throw new GatewayError('Resposta do Mercado Pago sem o pagamento', 502, 'invalid_response')
    const interaction = isObject(json.point_of_interaction) ? json.point_of_interaction : {}
    const data = isObject(interaction.transaction_data) ? interaction.transaction_data : {}
    const qrCode = text(data.qr_code)
    return {
        id,
        status,
        statusDetail: text(json.status_detail),
        externalReference: text(json.external_reference),
        amountCents: Math.round(Number(json.transaction_amount) * 100) || 0,
        pix: qrCode ? { qrCode, qrCodeBase64: text(data.qr_code_base64), ticketUrl: text(data.ticket_url) } : null,
    }
}

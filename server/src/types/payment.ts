// Contrato com o provedor de pagamento online (hoje, o Mercado Pago). O
// PaymentService só conhece esta interface; os testes usam um dublê.

export interface GatewayPix {
    // copia-e-cola
    qrCode: string
    // imagem do QR Code em base64 (pode vir vazia no sandbox)
    qrCodeBase64: string
    // página do Mercado Pago com o QR Code
    ticketUrl: string
}

// Uma order do Mercado Pago, só com o que a loja usa
export interface GatewayOrder {
    id: string
    // created, processed, action_required, processing, failed, canceled, refunded
    status: string
    statusDetail: string
    // id do nosso pedido
    externalReference: string
    paymentId: string | null
    pix: GatewayPix | null
}

export type GatewayPaymentMethod =
    | { kind: 'pix'; expiresInMinutes: number }
    // token gerado no navegador pelo MercadoPago.js; paymentMethodId é a bandeira (visa, master...)
    | { kind: 'card'; token: string; paymentMethodId: string; installments: number }

export interface NewGatewayOrder {
    // o mesmo valor devolve a mesma order: repetir a chamada não cobra duas vezes
    idempotencyKey: string
    externalReference: string
    amountCents: number
    payer: {
        email: string
        firstName?: string
        identification?: { type: 'CPF' | 'CNPJ'; number: string }
    }
    method: GatewayPaymentMethod
}

export interface PaymentGateway {
    createOrder(input: NewGatewayOrder): Promise<GatewayOrder>
    getOrder(id: string): Promise<GatewayOrder>
    // só para orders ainda não pagas
    cancelOrder(id: string, idempotencyKey: string): Promise<GatewayOrder>
    // estorno total de uma order paga
    refundOrder(id: string, idempotencyKey: string): Promise<GatewayOrder>
}

// Falha na conversa com o provedor. status 0 = sem resposta (rede, tempo esgotado)
export class GatewayError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly code: string
    ) {
        super(message)
        this.name = 'GatewayError'
    }

    // sem resposta ou erro do lado deles: vale tentar de novo
    get isTransient(): boolean {
        return this.status === 0 || this.status >= 500 || this.status === 429
    }
}

// O que a order do provedor significa para o pedido
export type PaymentOutcome = 'approved' | 'pending' | 'failed' | 'canceled' | 'expired' | 'refunded'

export const outcomeOf = ({ status, statusDetail }: Pick<GatewayOrder, 'status' | 'statusDetail'>): PaymentOutcome => {
    switch (status) {
        case 'processed':
            return statusDetail === 'refunded' || statusDetail === 'partially_refunded' ? 'refunded' : 'approved'
        case 'refunded':
            return 'refunded'
        case 'failed':
            return 'failed'
        case 'canceled':
        case 'cancelled':
            return statusDetail === 'expired' ? 'expired' : 'canceled'
        case 'expired':
            return 'expired'
        default:
            // created, action_required (Pix esperando), processing (cartão em análise)
            return 'pending'
    }
}

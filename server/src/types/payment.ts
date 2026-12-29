// Contrato com o provedor de pagamento online (hoje, o Mercado Pago). Os
// serviços só conhecem estas interfaces; os testes usam um dublê.

export interface GatewayPix {
    // copia-e-cola
    qrCode: string
    // imagem do QR Code em base64 (pode vir vazia no sandbox)
    qrCodeBase64: string
    // página do Mercado Pago com o QR Code
    ticketUrl: string
}

// Um pagamento do Mercado Pago, só com o que a loja usa
export interface GatewayPayment {
    id: string
    // pending, approved, authorized, in_process, in_mediation, rejected,
    // cancelled, refunded, charged_back
    status: string
    statusDetail: string
    // id do nosso pedido
    externalReference: string
    amountCents: number
    pix: GatewayPix | null
}

export type GatewayPaymentMethod =
    | { kind: 'pix'; expiresAt: Date }
    // token gerado no navegador pelo MercadoPago.js; paymentMethodId é a bandeira (visa, master...)
    | { kind: 'card'; token: string; paymentMethodId: string; installments: number }

export interface NewGatewayPayment {
    // o mesmo valor devolve o mesmo pagamento: repetir a chamada não cobra duas vezes
    idempotencyKey: string
    externalReference: string
    description: string
    amountCents: number
    // parte da plataforma; o resto fica com o dono do token, que paga a tarifa
    // do Mercado Pago
    applicationFeeCents: number
    payer: {
        email: string
        firstName?: string
        identification?: { type: 'CPF' | 'CNPJ'; number: string }
    }
    method: GatewayPaymentMethod
}

export type RefundOutcome = 'refunded' | 'processing'

// Cobranças na conta da loja: sellerToken é o acesso que ela autorizou (OAuth)
export interface PaymentGateway {
    createPayment(sellerToken: string, input: NewGatewayPayment): Promise<GatewayPayment>
    getPayment(sellerToken: string, id: string): Promise<GatewayPayment>
    // só para pagamentos ainda não aprovados
    cancelPayment(sellerToken: string, id: string, idempotencyKey: string): Promise<GatewayPayment>
    // Estorno total de um pagamento aprovado: a loja e a plataforma devolvem cada
    // uma a sua parte
    refundPayment(sellerToken: string, id: string, idempotencyKey: string): Promise<RefundOutcome>
}

// Acesso à conta de uma loja, como o Mercado Pago devolve
export interface SellerCredentials {
    // user_id do vendedor
    providerUserId: string
    accessToken: string
    // vale uma vez só: cada renovação devolve outro
    refreshToken: string | null
    expiresInSeconds: number
    // false: credencial de teste
    liveMode: boolean
}

export interface SellerAuthGateway {
    // página do Mercado Pago em que o dono da conta autoriza a plataforma
    authorizationUrl(input: { state: string; redirectUri: string }): string
    exchangeCode(input: { code: string; redirectUri: string }): Promise<SellerCredentials>
    refresh(refreshToken: string): Promise<SellerCredentials>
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

    // o token da loja não vale mais (revogado ou vencido)
    get isUnauthorized(): boolean {
        return this.status === 401
    }
}

// O que o pagamento do provedor significa para o pedido
export type PaymentOutcome = 'approved' | 'pending' | 'failed' | 'canceled' | 'expired' | 'refunded'

export const outcomeOf = ({
    status,
    statusDetail,
}: Pick<GatewayPayment, 'status' | 'statusDetail'>): PaymentOutcome => {
    switch (status) {
        // Estorno parcial (a loja devolveu um item pelo Mercado Pago) continua
        // aprovado. Em disputa, o dinheiro foi pago e ainda não voltou.
        case 'approved':
        case 'in_mediation':
            return 'approved'
        case 'refunded':
            return 'refunded'
        case 'charged_back':
            // contestação no cartão: volta para o cliente, a não ser que a loja ganhe
            return statusDetail === 'reimbursed' ? 'approved' : 'refunded'
        case 'rejected':
            return 'failed'
        case 'cancelled':
        case 'canceled':
            return statusDetail === 'expired' ? 'expired' : 'canceled'
        default:
            // pending (Pix esperando), in_process (cartão em análise), authorized
            return 'pending'
    }
}

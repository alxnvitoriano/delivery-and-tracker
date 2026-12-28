import type { PaymentMethod } from '../enums/OrderStatus.js'
import { renderOrderUpdate, renderPartnerUpdate, renderStoreUpdate } from '../utils/mailTemplates.js'

export interface MailRecipient {
    name: string
    email: string
}

export interface PasswordResetMail {
    to: MailRecipient
    resetUrl: string
    expiresInMinutes: number
}

// os momentos do pedido que viram e-mail para o cliente
// new_order vai para quem cuida da loja (lojistas; sem lojista, os ADMINs); os
// outros, para o cliente
export type OrderMailKind = 'received' | 'out_for_delivery' | 'cancelled' | 'new_order'

export interface OrderMailItem {
    name: string
    unit: string
    // adicionais, um texto por grupo: "Complementos: Granola, Banana"
    options: string[]
    quantity: number
    totalCents: number
}

// Retrato do pedido para o e-mail: só o que o texto usa, já sem tipos do Prisma
export interface OrderMail {
    number: string
    // acompanhar o pedido (cliente) ou a lista de pedidos do painel (loja)
    url: string
    // a loja que vende: o cliente fala com ela pelo telefone
    store: { name: string; phone: string }
    customerName: string
    items: OrderMailItem[]
    subtotalCents: number
    deliveryFeeCents: number
    // taxa de serviço, incluída no total
    platformFeeCents: number
    totalCents: number
    paymentMethod: PaymentMethod
    changeForCents: number | null
    address: string
    // só no "saiu para entrega": o cliente informa ao entregador
    deliveryCode: string | null
    partnerName: string | null
    cancelledBy: 'store' | 'customer' | null
    // motivo informado pela loja (o do cliente não volta para ele)
    cancelReason: string | null
    // pedido pago online e cancelado: estorno feito ou ainda em andamento
    refund: 'done' | 'pending' | null
}

export interface OrderUpdateMail {
    kind: OrderMailKind
    to: MailRecipient
    order: OrderMail
}

// Os momentos da loja que viram e-mail. signup vai para os ADMINs da plataforma
// (chegou uma inscrição); os outros, para os lojistas da loja.
export type StoreMailKind = 'signup' | 'approved' | 'reactivated' | 'rejected' | 'suspended'

export interface StoreUpdateMail {
    kind: StoreMailKind
    to: MailRecipient
    store: { name: string; phone: string }
    // só no signup: quem se inscreveu, para a plataforma entrar em contato
    owner: { name: string; phone: string } | null
    // só na recusa e na suspensão
    reason: string | null
    // painel do lojista ou, no signup, a lista de lojas do ADMIN
    url: string
}

// O cadastro do entregador. signup e resubmitted (corrigido) vão para a loja
// conferir; os outros, com a decisão dela, para o entregador.
export type PartnerMailKind = 'signup' | 'resubmitted' | 'approved' | 'rejected'

export interface PartnerUpdateMail {
    kind: PartnerMailKind
    to: MailRecipient
    store: { name: string }
    // só nos avisos para a loja. Os documentos não vão no e-mail.
    partner: { name: string; phone: string; vehicle: string } | null
    // só na recusa
    reason: string | null
    // lista de entregadores do painel (loja) ou o app do entregador
    url: string
}

// O provedor de verdade é o BrevoMailService (server.ts escolhe pelo .env);
// os testes usam um dublê que só guarda o que seria enviado.
export interface MailService {
    sendPasswordReset(mail: PasswordResetMail): Promise<void>
    sendOrderUpdate(mail: OrderUpdateMail): Promise<void>
    sendStoreUpdate(mail: StoreUpdateMail): Promise<void>
    sendPartnerUpdate(mail: PartnerUpdateMail): Promise<void>
}

// Sem provedor configurado. No desenvolvimento escreve no terminal do servidor;
// com revealLinks=false (produção) o link de redefinição nunca vai para o log.
export class ConsoleMailService implements MailService {
    constructor(private readonly options: { revealLinks: boolean }) {}

    async sendPasswordReset(mail: PasswordResetMail): Promise<void> {
        if (!this.options.revealLinks) {
            console.warn('[mail] Provedor de e-mail não configurado: link de redefinição de senha não enviado.')
            return
        }
        console.info(
            `[mail] Redefinição de senha para ${mail.to.email} (válido por ${mail.expiresInMinutes} min):\n${mail.resetUrl}`
        )
    }

    async sendOrderUpdate(mail: OrderUpdateMail): Promise<void> {
        if (!this.options.revealLinks) return
        console.info(`[mail] Para ${mail.to.email}: ${renderOrderUpdate(mail).subject}`)
    }

    async sendStoreUpdate(mail: StoreUpdateMail): Promise<void> {
        if (!this.options.revealLinks) return
        console.info(`[mail] Para ${mail.to.email}: ${renderStoreUpdate(mail).subject}`)
    }

    async sendPartnerUpdate(mail: PartnerUpdateMail): Promise<void> {
        if (!this.options.revealLinks) return
        console.info(`[mail] Para ${mail.to.email}: ${renderPartnerUpdate(mail).subject}`)
    }
}

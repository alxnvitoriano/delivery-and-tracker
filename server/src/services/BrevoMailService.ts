import type { BrevoConfig } from '../config/env.js'
import {
    renderOrderUpdate,
    renderPartnerUpdate,
    renderPasswordReset,
    renderStoreUpdate,
    type RenderedMail,
} from '../utils/mailTemplates.js'
import type {
    MailRecipient,
    MailService,
    OrderUpdateMail,
    PartnerUpdateMail,
    PasswordResetMail,
    StoreUpdateMail,
} from './MailService.js'

const SEND_TIMEOUT_MS = 10_000
const MAX_DETAIL_LENGTH = 300
const EMAIL_IN_TEXT = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+/g

// O Brevo respondeu com erro (chave errada, IP não autorizado, remetente não verificado, limite do plano...).
// detail é a mensagem do Brevo: o code sozinho não diferencia, por exemplo, chave errada de IP bloqueado (os dois são 401)
export class MailDeliveryError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        readonly detail: string | null = null
    ) {
        super(`Brevo respondeu ${status} (${code})${detail ? `: ${detail}` : ''}`)
        this.name = 'MailDeliveryError'
    }
}

// A mensagem vai para o log: uma linha só, sem e-mails e com tamanho limitado
function errorDetail(body: unknown): string | null {
    if (typeof body !== 'object' || body === null || !('message' in body) || typeof body.message !== 'string') return null
    const text = body.message
        .replace(/[\u0000-\u001f\u007f]+/g, ' ')
        .replace(EMAIL_IN_TEXT, '[e-mail]')
        .replace(/\s+/g, ' ')
        .trim()
    if (text === '') return null
    return text.length > MAX_DETAIL_LENGTH ? `${text.slice(0, MAX_DETAIL_LENGTH - 1)}…` : text
}

// Envio pela API HTTP do Brevo (POST /v3/smtp/email), sem SDK
export class BrevoMailService implements MailService {
    constructor(private readonly config: BrevoConfig) {}

    sendPasswordReset(mail: PasswordResetMail): Promise<void> {
        return this.send(mail.to, renderPasswordReset(mail), 'senha')
    }

    sendOrderUpdate(mail: OrderUpdateMail): Promise<void> {
        return this.send(mail.to, renderOrderUpdate(mail), `pedido-${mail.kind}`)
    }

    sendStoreUpdate(mail: StoreUpdateMail): Promise<void> {
        return this.send(mail.to, renderStoreUpdate(mail), `loja-${mail.kind}`)
    }

    sendPartnerUpdate(mail: PartnerUpdateMail): Promise<void> {
        return this.send(mail.to, renderPartnerUpdate(mail), `entregador-${mail.kind}`)
    }

    private async send(to: MailRecipient, mail: RenderedMail, tag: string): Promise<void> {
        const res = await fetch(`${this.config.apiUrl}/v3/smtp/email`, {
            method: 'POST',
            headers: {
                'api-key': this.config.apiKey,
                'content-type': 'application/json',
                accept: 'application/json',
            },
            body: JSON.stringify({
                sender: this.config.sender,
                to: [{ email: to.email, name: to.name }],
                subject: mail.subject,
                htmlContent: mail.html,
                textContent: mail.text,
                tags: [tag],
            }),
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        })
        if (res.ok) return
        const body: unknown = await res.json().catch(() => null)
        const code =
            typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string' ? body.code : 'unknown'
        throw new MailDeliveryError(res.status, code, errorDetail(body))
    }
}

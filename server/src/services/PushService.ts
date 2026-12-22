import { Errors } from '../errors/AppError.js'
import type { PushSubscriptionData, PushSubscriptionRepository } from '../repositories/PushSubscriptionRepository.js'
import type { PushMessage, PushSender } from './PushSender.js'

export interface PushServiceDeps {
    subscriptions: PushSubscriptionRepository
    // null: sem chaves VAPID, notificações desligadas
    sender: PushSender | null
    publicKey: string | null
    log?: (message: string, error?: unknown) => void
}

export interface PushStatus {
    enabled: boolean
    // o navegador precisa dela para criar a inscrição
    publicKey: string | null
}

// Notificações do painel (lojista e ADMIN): guarda os aparelhos que ativaram e
// envia os avisos. Uma falha no envio só vai para o log, como nos e-mails.
export class PushService {
    private readonly log: (message: string, error?: unknown) => void

    constructor(private readonly deps: PushServiceDeps) {
        this.log = deps.log ?? ((message, error) => console.error(message, error))
    }

    status(): PushStatus {
        const enabled = this.deps.sender !== null && this.deps.publicKey !== null
        return { enabled, publicKey: enabled ? this.deps.publicKey : null }
    }

    async subscribe(userId: string, data: PushSubscriptionData): Promise<void> {
        if (!this.status().enabled) throw Errors.pushUnavailable()
        await this.deps.subscriptions.save(userId, data)
    }

    // desligar no aparelho (ou sair da conta nele) funciona mesmo com o push desligado
    unsubscribe(userId: string, endpoint: string): Promise<void> {
        return this.deps.subscriptions.remove(userId, endpoint)
    }

    // nunca falha: quem chama (o aviso de pedido) não deve cair por causa do push
    async sendToUsers(userIds: readonly string[], message: PushMessage): Promise<void> {
        const sender = this.deps.sender
        if (!sender || userIds.length === 0) return
        try {
            const subscriptions = await this.deps.subscriptions.listForUsers(userIds)
            await Promise.all(
                subscriptions.map(async (subscription) => {
                    try {
                        const result = await sender.send(subscription, message)
                        if (result === 'gone') await this.deps.subscriptions.removeByEndpoint(subscription.endpoint)
                    } catch (error) {
                        // só o resumo: o erro do web-push traz o endpoint, que é a "senha" do aparelho
                        this.log(`[push] Falha ao enviar "${message.title}" a um aparelho`, summarize(error))
                    }
                })
            )
        } catch (error) {
            this.log(`[push] Não foi possível enviar "${message.title}"`, error)
        }
    }
}

function summarize(error: unknown): string {
    if (!(error instanceof Error)) return String(error)
    const status = (error as { statusCode?: unknown }).statusCode
    return typeof status === 'number' ? `${error.message} (HTTP ${status})` : error.message
}

import webpush, { WebPushError } from 'web-push'
import type { VapidConfig } from '../config/env.js'
import type { PushSubscriptionData } from '../repositories/PushSubscriptionRepository.js'

// O que aparece na notificação. url é um caminho do site ("/painel/orders"):
// o service worker abre essa página no clique.
export interface PushMessage {
    title: string
    body: string
    url: string
    // notificações com a mesma tag se substituem em vez de empilhar
    tag: string
}

// gone: o aparelho cancelou as notificações (ou trocou de inscrição); apagar
export type PushResult = 'sent' | 'gone'

export interface PushSender {
    send(subscription: PushSubscriptionData, message: PushMessage): Promise<PushResult>
}

// um pedido novo sem resposta em 1 hora já perdeu o sentido como aviso
const TTL_SECONDS = 60 * 60
const TIMEOUT_MS = 10_000

// Envia pelo protocolo Web Push (o serviço de push de cada navegador entrega ao
// aparelho), assinado com as chaves VAPID do servidor.
export class WebPushSender implements PushSender {
    constructor(private readonly vapid: VapidConfig) {}

    async send(subscription: PushSubscriptionData, message: PushMessage): Promise<PushResult> {
        try {
            await webpush.sendNotification(
                { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
                JSON.stringify(message),
                {
                    vapidDetails: this.vapid,
                    TTL: TTL_SECONDS,
                    urgency: 'high',
                    timeout: TIMEOUT_MS,
                }
            )
            return 'sent'
        } catch (error) {
            // 404/410: a inscrição não existe mais
            if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return 'gone'
            throw error
        }
    }
}

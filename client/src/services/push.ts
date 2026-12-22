import { request } from './api'

// Notificações do painel (/api/push): lojista e ADMIN.

export interface PushServerStatus {
    // false: o servidor está sem as chaves VAPID (o painel esconde o botão)
    enabled: boolean
    publicKey: string | null
}

export const getPushStatus = () => request<PushServerStatus>('/push/public-key')

// o corpo é o subscription.toJSON() do navegador
export const savePushSubscription = async (
    subscription: PushSubscriptionJSON
) => {
    await request('/push/subscriptions', { method: 'POST', body: subscription })
}

export const deletePushSubscription = async (endpoint: string) => {
    await request('/push/subscriptions', {
        method: 'DELETE',
        body: { endpoint },
    })
}

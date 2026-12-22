import { deletePushSubscription } from '../services/push'

// O que o navegador oferece para as notificações do painel (Web Push).

export const SERVICE_WORKER_URL = '/sw.js'

export const isPushSupported = (): boolean =>
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window

// iPhone e iPad (o iPad se apresenta como Mac com tela de toque)
export const isAppleMobile = (): boolean =>
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// aberto como app (da tela de início), não numa aba do navegador
export const isInstalledApp = (): boolean =>
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true

// o service worker só cuida das notificações: registrar em toda visita é
// barato, e deixa o site instalável como app
export function registerServiceWorker(): void {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register(SERVICE_WORKER_URL).catch(() => undefined)
}

// a chave VAPID vem em base64url; o navegador quer os bytes
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
    const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4))
        .replace(/-/g, '+')
        .replace(/_/g, '/')
    const raw = atob(base64)
    const bytes = new Uint8Array(new ArrayBuffer(raw.length))
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
    return bytes
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
    if (!isPushSupported()) return null
    const registration = await navigator.serviceWorker.getRegistration()
    return (await registration?.pushManager.getSubscription()) ?? null
}

// Ao sair da conta: este aparelho para de receber os avisos dela. Precisa
// rodar antes de encerrar a sessão (a API exige login). Nunca falha.
export async function forgetPushSubscription(): Promise<void> {
    try {
        const subscription = await currentPushSubscription()
        if (!subscription) return
        await deletePushSubscription(subscription.endpoint).catch(
            () => undefined
        )
        await subscription.unsubscribe()
    } catch {
        // sem notificações neste navegador: nada a desfazer
    }
}

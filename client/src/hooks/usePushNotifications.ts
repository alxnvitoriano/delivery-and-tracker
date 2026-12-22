import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { ApiError } from '../services/api'
import {
    deletePushSubscription,
    getPushStatus,
    savePushSubscription,
} from '../services/push'
import {
    SERVICE_WORKER_URL,
    base64UrlToBytes,
    currentPushSubscription,
    isAppleMobile,
    isInstalledApp,
    isPushSupported,
} from '../utils/push'

export type PushState =
    | 'checking'
    // navegador sem notificações
    | 'unsupported'
    // iPhone/iPad: só recebe notificações com o site instalado na tela de início
    | 'install-first'
    // servidor sem as chaves VAPID: o botão some
    | 'unavailable'
    // a pessoa bloqueou as notificações deste site no navegador
    | 'denied'
    | 'off'
    | 'on'

const initialState = (): PushState => {
    if (isPushSupported()) return 'checking'
    return isAppleMobile() && !isInstalledApp()
        ? 'install-first'
        : 'unsupported'
}

// a inscrição foi feita com esta chave? (trocar as chaves VAPID invalida as antigas)
const sameKey = (subscription: PushSubscription, key: string): boolean => {
    const current = subscription.options?.applicationServerKey
    if (!current) return true
    const expected = base64UrlToBytes(key)
    const bytes = new Uint8Array(current)
    return (
        bytes.length === expected.length &&
        bytes.every((byte, i) => byte === expected[i])
    )
}

const failure = (error: unknown, fallback: string): string =>
    error instanceof ApiError ? error.message : fallback

// Notificações de pedido novo no aparelho de quem cuida da loja (painel).
export function usePushNotifications() {
    const [state, setState] = useState<PushState>(initialState)
    const [busy, setBusy] = useState(false)
    const publicKey = useRef<string | null>(null)

    // ao abrir o painel: o servidor manda? este aparelho já está ativado?
    useEffect(() => {
        if (!isPushSupported()) return
        let cancelled = false
        const check = async (): Promise<PushState> => {
            const status = await getPushStatus()
            if (!status.enabled || !status.publicKey) return 'unavailable'
            publicKey.current = status.publicKey
            if (Notification.permission === 'denied') return 'denied'
            const subscription = await currentPushSubscription()
            if (!subscription || Notification.permission !== 'granted')
                return 'off'
            if (!sameKey(subscription, status.publicKey)) {
                await subscription.unsubscribe()
                return 'off'
            }
            // o aparelho pode ter trocado de conta ou de inscrição: o servidor fica em dia
            await savePushSubscription(subscription.toJSON())
            return 'on'
        }
        check()
            .catch(() => 'unavailable' as const)
            .then((next) => {
                if (!cancelled) setState(next)
            })
        return () => {
            cancelled = true
        }
    }, [])

    const enable = useCallback(async () => {
        const key = publicKey.current
        if (!key) return
        setBusy(true)
        try {
            // precisa vir do clique: o navegador só pergunta com um gesto da pessoa
            const permission = await Notification.requestPermission()
            if (permission !== 'granted') {
                setState(permission === 'denied' ? 'denied' : 'off')
                return
            }
            await navigator.serviceWorker.register(SERVICE_WORKER_URL)
            const registration = await navigator.serviceWorker.ready
            const subscription =
                (await registration.pushManager.getSubscription()) ??
                (await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: base64UrlToBytes(key),
                }))
            await savePushSubscription(subscription.toJSON())
            setState('on')
            toast.success(
                'Notificações de pedido novo ativadas neste aparelho.'
            )
        } catch (error) {
            toast.error(
                failure(
                    error,
                    'Não foi possível ativar as notificações neste navegador.'
                )
            )
        } finally {
            setBusy(false)
        }
    }, [])

    const disable = useCallback(async () => {
        setBusy(true)
        try {
            const subscription = await currentPushSubscription()
            if (subscription) {
                await deletePushSubscription(subscription.endpoint)
                await subscription.unsubscribe()
            }
            setState('off')
        } catch (error) {
            toast.error(
                failure(error, 'Não foi possível desligar as notificações.')
            )
        } finally {
            setBusy(false)
        }
    }, [])

    return { state, busy, enable, disable }
}

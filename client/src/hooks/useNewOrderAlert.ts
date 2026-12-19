import { useEffect, useEffectEvent, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { listOrders } from '../services/orders'
import { useRemoteData } from './useRemoteData'

// de quanto em quanto tempo o painel confere se chegou pedido
export const NEW_ORDER_POLL_MS = 30_000
// pedidos mais novos comparados a cada conferência
const RECENT_PENDING = 5
const SOUND_KEY = 'mucurifood:order-sound'
// a tela de pedidos avisa quando muda um pedido, para o contador não esperar 30 s
const ORDERS_CHANGED = 'mucurifood:orders-changed'

export const notifyOrdersChanged = () =>
    window.dispatchEvent(new Event(ORDERS_CHANGED))

const readSoundPreference = () => {
    try {
        return localStorage.getItem(SOUND_KEY) !== 'off'
    } catch {
        return true
    }
}

// Dois bipes curtos, feitos na hora (sem arquivo de áudio). O navegador só
// deixa tocar depois que a pessoa clicou em algo na página; antes disso, fica
// em silêncio sem erro.
export function playOrderSound() {
    try {
        const AudioCtx =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
                .webkitAudioContext
        if (!AudioCtx) return
        const audio = new AudioCtx()
        ;[0, 0.25].forEach((start) => {
            const tone = audio.createOscillator()
            const gain = audio.createGain()
            tone.frequency.value = 880
            gain.gain.setValueAtTime(0.2, audio.currentTime + start)
            gain.gain.exponentialRampToValueAtTime(
                0.001,
                audio.currentTime + start + 0.2
            )
            tone.connect(gain).connect(audio.destination)
            tone.start(audio.currentTime + start)
            tone.stop(audio.currentTime + start + 0.2)
        })
        window.setTimeout(() => void audio.close(), 1000)
    } catch {
        // sem áudio no navegador: o aviso na tela basta
    }
}

/**
 * Pedidos esperando a confirmação da loja, conferidos a cada 30 s em qualquer
 * página do painel. Quando aparece um pedido que não estava na conferência
 * anterior, mostra um aviso e, com o som ligado, toca dois bipes. O número
 * também vai para o título da aba.
 */
export function useNewOrderAlert(storeId: string | undefined) {
    const [soundOn, setSoundOn] = useState(readSoundPreference)
    const latest = useRemoteData(
        storeId ? `new-orders:${storeId}` : null,
        async (signal) => ({
            storeId: storeId!,
            page: await listOrders(
                { storeId, status: 'PENDING', limit: RECENT_PENDING },
                signal
            ),
        })
    )
    // a contagem só vale para a loja aberta (lastData pode ser da anterior)
    const shown = latest.data ?? latest.lastData
    const pending = shown && shown.storeId === storeId ? shown.page.total : null

    // confere de novo a cada 30 s, só com a aba à vista
    const refresh = useEffectEvent(() => {
        if (document.visibilityState === 'visible') latest.reload()
    })
    const refreshNow = useEffectEvent(() => latest.reload())
    useEffect(() => {
        if (!storeId) return
        const timer = window.setInterval(refresh, NEW_ORDER_POLL_MS)
        window.addEventListener(ORDERS_CHANGED, refreshNow)
        return () => {
            window.clearInterval(timer)
            window.removeEventListener(ORDERS_CHANGED, refreshNow)
        }
    }, [storeId])

    // os pedidos já vistos na loja aberta; a primeira conferência só registra
    const seen = useRef<{ storeId: string; ids: Set<string> } | null>(null)
    const announce = useEffectEvent((count: number) => {
        toast.success(
            count === 1
                ? 'Pedido novo! Confira em Pedidos.'
                : `${count} pedidos novos! Confira em Pedidos.`,
            { id: 'new-order', duration: 8000 }
        )
        if (soundOn) playOrderSound()
    })
    useEffect(() => {
        const result = latest.data
        if (!result) return
        const ids = result.page.items.map((order) => order.id)
        const before = seen.current
        if (before?.storeId !== result.storeId) {
            seen.current = { storeId: result.storeId, ids: new Set(ids) }
            return
        }
        const arrived = ids.filter((id) => !before.ids.has(id))
        arrived.forEach((id) => before.ids.add(id))
        if (arrived.length > 0) announce(arrived.length)
    }, [latest.data])

    // "(2) Mucuri Foods": o número aparece mesmo com outra aba na frente
    useEffect(() => {
        if (!pending) return
        const original = document.title
        document.title = `(${pending}) ${original}`
        return () => {
            document.title = original
        }
    }, [pending])

    const toggleSound = () => {
        const next = !soundOn
        setSoundOn(next)
        try {
            localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
        } catch {
            // sem localStorage: vale só nesta aba
        }
        // o clique libera o áudio no navegador: o bipe confirma que funciona
        if (next) playOrderSound()
    }

    return { pending, soundOn, toggleSound }
}

import { useEffect, useEffectEvent, useState } from 'react'
import { shareMyLocation } from '../services/orders'
import { GEOLOCATION_SUPPORTED, toGeoPoint } from '../utils/geolocation'

export type SharingStatus =
    | 'off'
    // esperando a permissão ou o primeiro sinal do GPS
    | 'locating'
    | 'sharing'
    // o envio falhou (sem internet, limite); tenta de novo no próximo ciclo
    | 'failed'
    | 'denied'
    // GPS sem sinal ou demorando
    | 'unavailable'
    | 'unsupported'

export interface LocationSharing {
    status: SharingStatus
    // último envio aceito pela API
    sentAt: Date | null
}

// o acompanhamento do cliente atualiza no mesmo ritmo
export const SHARE_EVERY_MS = 15_000
const TICK_MS = 5_000

const OFF: LocationSharing = { status: 'off', sentAt: null }
const STARTING: LocationSharing = { status: 'locating', sentAt: null }

// Envia a posição do entregador enquanto ele tem pedido saindo para entrega.
// onTheWay: true = tem pedido em rota; false = não tem; undefined = a tela não
// sabe agora (outra aba ou outra página carregada) e mantém o que estava.
// Quando a API responde que nenhum pedido recebeu a posição, para e chama
// onIdle para a tela buscar a lista atual.
export function useLocationSharing(
    onTheWay: boolean | undefined,
    onIdle: () => void
): LocationSharing {
    const [running, setRunning] = useState(false)
    const [sharing, setSharing] = useState<LocationSharing>(STARTING)

    // liga e desliga só quando a informação da tela muda
    const [seen, setSeen] = useState<boolean | undefined>(undefined)
    if (onTheWay !== seen) {
        setSeen(onTheWay)
        if (onTheWay !== undefined && onTheWay !== running) {
            setRunning(onTheWay)
            setSharing(STARTING)
        }
    }

    const idle = useEffectEvent(onIdle)

    useEffect(() => {
        if (!running || !GEOLOCATION_SUPPORTED) return

        let latest: GeolocationPosition | null = null
        let sending = false
        let lastSentAt = 0
        let stopped = false

        // um envio a cada SHARE_EVERY_MS (1 s de tolerância para o timer atrasar)
        const send = async () => {
            if (!latest || sending || stopped) return
            if (Date.now() - lastSentAt < SHARE_EVERY_MS - 1_000) return
            sending = true
            lastSentAt = Date.now()
            try {
                const updated = await shareMyLocation(toGeoPoint(latest))
                if (stopped) return
                if (updated === 0) {
                    setRunning(false)
                    idle()
                } else {
                    setSharing({ status: 'sharing', sentAt: new Date() })
                }
            } catch {
                if (!stopped)
                    setSharing((prev) => ({ ...prev, status: 'failed' }))
            } finally {
                sending = false
            }
        }

        const watchId = navigator.geolocation.watchPosition(
            (position) => {
                latest = position
                // a primeira posição vai na hora; as outras, no ritmo certo
                void send()
            },
            (error) => {
                if (error.code === error.PERMISSION_DENIED) {
                    navigator.geolocation.clearWatch(watchId)
                    setSharing({ status: 'denied', sentAt: null })
                } else if (!latest) {
                    setSharing((prev) => ({ ...prev, status: 'unavailable' }))
                }
            },
            { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 }
        )
        // parado no lugar, o GPS não avisa nada: reenvia para o cliente saber
        // que a posição continua valendo
        const timer = setInterval(() => void send(), TICK_MS)

        return () => {
            stopped = true
            navigator.geolocation.clearWatch(watchId)
            clearInterval(timer)
        }
    }, [running])

    if (!running) return OFF
    if (!GEOLOCATION_SUPPORTED) return { status: 'unsupported', sentAt: null }
    return sharing
}

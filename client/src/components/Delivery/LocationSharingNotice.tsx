import {
    Loader2Icon,
    LocateOffIcon,
    NavigationIcon,
    TriangleAlertIcon,
    type LucideIcon,
} from 'lucide-react'
import type {
    LocationSharing,
    SharingStatus,
} from '../../hooks/useLocationSharing'

type Tone = 'info' | 'ok' | 'warn'

const CONTENT: Record<
    Exclude<SharingStatus, 'off'>,
    { icon: LucideIcon; tone: Tone; title: string; text: string }
> = {
    locating: {
        icon: Loader2Icon,
        tone: 'info',
        title: 'Ativando sua localização...',
        text: 'Permita o acesso à localização para o cliente acompanhar a entrega no mapa.',
    },
    sharing: {
        icon: NavigationIcon,
        tone: 'ok',
        title: 'O cliente está vendo você no mapa',
        text: 'Sua localização é enviada só enquanto a entrega está em rota.',
    },
    failed: {
        icon: TriangleAlertIcon,
        tone: 'warn',
        title: 'Não foi possível enviar sua localização',
        text: 'Confira a internet. O envio tenta de novo sozinho.',
    },
    unavailable: {
        icon: LocateOffIcon,
        tone: 'warn',
        title: 'Sem sinal de GPS',
        text: 'Assim que o aparelho encontrar sua posição, o envio começa.',
    },
    denied: {
        icon: LocateOffIcon,
        tone: 'warn',
        title: 'Localização bloqueada',
        text: 'Libere a localização deste site nas configurações do navegador e recarregue a página para o cliente ver você no mapa.',
    },
    unsupported: {
        icon: LocateOffIcon,
        tone: 'warn',
        title: 'Este navegador não informa a localização',
        text: 'Use o navegador do celular para o cliente acompanhar a entrega no mapa.',
    },
}

const TONES: Record<Tone, string> = {
    info: 'border-app-border bg-white text-zinc-700',
    ok: 'border-green-200 bg-green-50 text-green-800',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
}

const formatTime = (date: Date) =>
    date.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    })

// Estado do envio da posição, enquanto o entregador tem pedido em rota
export default function LocationSharingNotice({
    sharing,
}: {
    sharing: LocationSharing
}) {
    if (sharing.status === 'off') return null
    const { icon: Icon, tone, title, text } = CONTENT[sharing.status]

    return (
        <div
            role="status"
            className={`flex items-start gap-3 rounded-2xl border px-4 py-3 ${TONES[tone]}`}
        >
            <Icon
                aria-hidden="true"
                className={`mt-0.5 size-5 shrink-0 ${sharing.status === 'locating' ? 'animate-spin' : ''}`}
            />
            <div className="text-sm">
                <p className="font-semibold">{title}</p>
                <p className="opacity-90">
                    {text}
                    {sharing.sentAt &&
                        ` Último envio às ${formatTime(sharing.sentAt)}.`}
                </p>
            </div>
        </div>
    )
}

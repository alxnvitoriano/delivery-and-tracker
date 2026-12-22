import { BellIcon, BellOffIcon, BellRingIcon, Loader2Icon } from 'lucide-react'
import { usePushNotifications } from '../../hooks/usePushNotifications'

const rowClass =
    'text-app-text-light flex w-full items-center gap-2 rounded-md p-2.5 text-xs'

// Notificação de pedido novo neste aparelho (celular ou computador), mesmo com
// o painel fechado. Fica abaixo do botão do som, no menu do painel.
export default function PushToggle() {
    const { state, busy, enable, disable } = usePushNotifications()

    if (state === 'checking' || state === 'unavailable') return null

    if (state === 'unsupported') {
        return (
            <p className={rowClass}>
                <BellOffIcon className="size-4 shrink-0" />
                Este navegador não recebe notificações.
            </p>
        )
    }
    if (state === 'install-first') {
        return (
            <p className={rowClass}>
                <BellOffIcon className="size-4 shrink-0" />
                No iPhone, toque em Compartilhar e em &quot;Adicionar à Tela de
                Início&quot;. Abra o MucuriFood por lá para ativar as
                notificações.
            </p>
        )
    }
    if (state === 'denied') {
        return (
            <p className={rowClass}>
                <BellOffIcon className="size-4 shrink-0" />
                Notificações bloqueadas. Libere nas configurações do site no
                navegador.
            </p>
        )
    }

    const on = state === 'on'
    return (
        <button
            type="button"
            onClick={on ? disable : enable}
            disabled={busy}
            aria-pressed={on}
            className={`${rowClass} transition-colors hover:bg-orange-50 hover:text-zinc-900 disabled:opacity-60`}
        >
            {busy ? (
                <Loader2Icon className="size-4 shrink-0 animate-spin" />
            ) : on ? (
                <BellRingIcon className="size-4 shrink-0" />
            ) : (
                <BellIcon className="size-4 shrink-0" />
            )}
            {on
                ? 'Notificações ligadas neste aparelho'
                : 'Ativar notificações de pedido novo'}
        </button>
    )
}

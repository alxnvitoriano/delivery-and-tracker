interface Props {
    // do produto ou do adicional
    name: string
    isAvailable: boolean
    busy: boolean
    onToggle: () => void
}

// Faltou? A loja desliga aqui e liga de novo quando voltar.
export default function AvailabilitySwitch({
    name,
    isAvailable,
    busy,
    onToggle,
}: Props) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={isAvailable}
            aria-label={`${name} disponível`}
            onClick={onToggle}
            disabled={busy}
            className="flex items-center gap-2 text-xs font-semibold disabled:opacity-60"
        >
            <span
                aria-hidden
                className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${isAvailable ? 'bg-green-600' : 'bg-zinc-400'}`}
            >
                <span
                    className={`size-5 rounded-full bg-white shadow transition-transform ${isAvailable ? 'translate-x-5' : ''}`}
                />
            </span>
            <span className={isAvailable ? 'text-green-700' : 'text-red-700'}>
                {isAvailable ? 'Disponível' : 'Indisponível'}
            </span>
        </button>
    )
}

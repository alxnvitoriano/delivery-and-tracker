import { useEffect, useEffectEvent, useState } from 'react'
import toast from 'react-hot-toast'
import { CopyIcon, ExternalLinkIcon, QrCodeIcon } from 'lucide-react'
import type { OrderPayment } from '../../types'
import { formatRemaining } from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'

interface PixPaymentProps {
    pix: NonNullable<OrderPayment['pix']>
    expiresAt: string | null
    total: number
    // venceu: a página confere com a API (que cancela o pedido)
    onExpire: () => void
}

// QR Code e copia e cola do Pix, com o tempo que falta. A página consulta a
// API a cada poucos segundos e troca este painel pelo andamento quando pagar.
export default function PixPayment({
    pix,
    expiresAt,
    total,
    onExpire,
}: PixPaymentProps) {
    const deadline = expiresAt ? new Date(expiresAt).getTime() : null
    const [now, setNow] = useState(() => Date.now())
    const remaining = deadline === null ? null : deadline - now
    const expired = remaining !== null && remaining <= 0

    const expire = useEffectEvent(onExpire)
    useEffect(() => {
        if (deadline === null) return
        const timer = setInterval(() => {
            const current = Date.now()
            setNow(current)
            if (current >= deadline) {
                clearInterval(timer)
                expire()
            }
        }, 1000)
        return () => clearInterval(timer)
    }, [deadline])

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(pix.qrCode)
            toast.success('Código Pix copiado')
        } catch {
            toast.error('Não foi possível copiar. Selecione o código e copie.')
        }
    }

    return (
        <section className="rounded-2xl bg-white p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-app-green flex items-center gap-2 text-lg font-semibold">
                        <QrCodeIcon className="size-5" />
                        Pague com Pix
                    </h2>
                    <p className="text-app-text-light text-sm">
                        {formatPrice(total)} · a loja recebe o pedido assim que
                        o pagamento cair.
                    </p>
                </div>
                {remaining !== null && (
                    <p
                        className={`rounded-full px-3 py-1 text-sm font-semibold tabular-nums ${
                            expired
                                ? 'bg-red-100 text-red-700'
                                : 'bg-app-cream text-app-green'
                        }`}
                    >
                        {expired
                            ? 'Prazo encerrado'
                            : `Vence em ${formatRemaining(remaining)}`}
                    </p>
                )}
            </div>

            <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
                {pix.qrCodeBase64 && (
                    <img
                        src={`data:image/png;base64,${pix.qrCodeBase64}`}
                        alt="QR Code do Pix"
                        className="border-app-border mx-auto size-48 rounded-xl border bg-white p-2"
                    />
                )}
                <div className="min-w-0 space-y-3">
                    <ol className="text-app-text-light list-decimal space-y-1 pl-5 text-sm">
                        <li>Abra o app do seu banco e escolha Pix.</li>
                        <li>Leia o QR Code ou cole o código abaixo.</li>
                        <li>
                            Confirme o pagamento. Esta página atualiza sozinha.
                        </li>
                    </ol>
                    <label
                        htmlFor="pix-code"
                        className="text-app-green block text-sm font-medium"
                    >
                        Pix copia e cola
                    </label>
                    <textarea
                        id="pix-code"
                        readOnly
                        rows={3}
                        value={pix.qrCode}
                        onFocus={(e) => e.currentTarget.select()}
                        className="border-app-border bg-app-cream/40 w-full resize-none rounded-xl border p-3 font-mono text-xs break-all outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={copy}
                            disabled={expired}
                            className="bg-app-orange hover:bg-app-orange-dark flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                        >
                            <CopyIcon className="size-4" />
                            Copiar código
                        </button>
                        {pix.ticketUrl && (
                            <a
                                href={pix.ticketUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-app-green hover:bg-app-cream flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors"
                            >
                                <ExternalLinkIcon className="size-4" />
                                Abrir no Mercado Pago
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </section>
    )
}

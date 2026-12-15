import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../services/api'
import Modal from '../Modal'

const CODE_LENGTH = 6

interface Props {
    // se lançar erro (código errado, bloqueado), a mensagem aparece no modal
    onConfirm: (code: string) => Promise<void>
    onClose: () => void
}

// O entregador digita o código que o cliente vê na página do pedido
export default function DeliveryCodeModal({ onConfirm, onClose }: Props) {
    const [code, setCode] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault()
        if (code.length !== CODE_LENGTH || submitting) return
        setSubmitting(true)
        setError('')
        try {
            await onConfirm(code)
        } catch (err) {
            setError(errorMessage(err))
            setCode('')
            setSubmitting(false)
        }
    }

    return (
        <Modal
            title="Código de entrega"
            onClose={submitting ? () => undefined : onClose}
        >
            <form
                onSubmit={handleSubmit}
                noValidate
            >
                <p className="mb-5 text-sm text-zinc-500">
                    Peça ao cliente o código de 6 dígitos que aparece na página
                    de acompanhamento do pedido.
                </p>
                <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-label="Código de 6 dígitos"
                    aria-invalid={error ? true : undefined}
                    maxLength={CODE_LENGTH}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="border-app-border focus:border-app-green mb-4 w-full rounded-xl border px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] outline-none"
                />
                {error && (
                    <p
                        role="alert"
                        className="mb-4 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700"
                    >
                        {error}
                    </p>
                )}
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="flex-1 rounded-xl bg-zinc-100 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-200 disabled:opacity-50"
                    >
                        Voltar
                    </button>
                    <button
                        type="submit"
                        disabled={code.length !== CODE_LENGTH || submitting}
                        className="flex-1 rounded-xl bg-green-600 py-2.5 text-sm font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-50"
                    >
                        {submitting ? 'Confirmando...' : 'Confirmar entrega'}
                    </button>
                </div>
            </form>
        </Modal>
    )
}

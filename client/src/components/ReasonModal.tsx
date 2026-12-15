import { useState, type FormEvent } from 'react'
import { errorMessage } from '../services/api'
import Modal from './Modal'

// mesmos limites da API para motivo de cancelamento e devolução
const MIN_REASON = 3
const MAX_REASON = 300

interface Props {
    title: string
    description: string
    // false: o motivo é opcional (cancelamento pelo cliente)
    required?: boolean
    confirmLabel: string
    busyLabel: string
    // recebe o motivo sem espaços nas pontas; se lançar erro, ele aparece no modal
    onConfirm: (reason: string) => Promise<void>
    onClose: () => void
}

// Pede o motivo antes de uma ação que encerra ou devolve um pedido
export default function ReasonModal({
    title,
    description,
    required = true,
    confirmLabel,
    busyLabel,
    onConfirm,
    onClose,
}: Props) {
    const [reason, setReason] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')

    const trimmed = reason.trim()
    const tooShort =
        trimmed.length < MIN_REASON && (required || trimmed.length > 0)

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault()
        if (tooShort || submitting) return
        setSubmitting(true)
        setError('')
        try {
            await onConfirm(trimmed)
        } catch (err) {
            setError(errorMessage(err))
            setSubmitting(false)
        }
    }

    return (
        <Modal
            title={title}
            onClose={submitting ? () => undefined : onClose}
        >
            <form
                onSubmit={handleSubmit}
                noValidate
            >
                <p className="mb-4 text-sm text-zinc-500">{description}</p>
                <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    maxLength={MAX_REASON}
                    aria-label={required ? 'Motivo' : 'Motivo (opcional)'}
                    aria-describedby="reason-hint"
                    placeholder={required ? 'Motivo...' : 'Motivo (opcional)'}
                    className="border-app-border focus:border-app-green w-full resize-none rounded-xl border px-4 py-3 text-sm outline-none"
                />
                <p
                    id="reason-hint"
                    className="mt-1 mb-4 text-xs text-zinc-400"
                >
                    {trimmed.length > 0 && trimmed.length < MIN_REASON
                        ? `Escreva pelo menos ${MIN_REASON} caracteres.`
                        : `${reason.length}/${MAX_REASON}`}
                </p>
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
                        disabled={tooShort || submitting}
                        className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                    >
                        {submitting ? busyLabel : confirmLabel}
                    </button>
                </div>
            </form>
        </Modal>
    )
}

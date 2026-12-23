import { useState, type FormEvent } from 'react'
import { StarIcon } from 'lucide-react'
import type { ReviewInput } from '../types'
import { errorMessage } from '../services/api'
import { inputClass } from '../utils/form'
import { Field } from './FormField'
import Modal from './Modal'

// mesmo limite da API
const MAX_COMMENT = 500

const RATING_LABELS = ['Muito ruim', 'Ruim', 'Regular', 'Bom', 'Muito bom']

interface Props {
    productName: string
    // a avaliação já dada, quando o cliente vai mudar
    initial?: ReviewInput
    // se lançar erro, ele aparece no modal
    onSave: (input: ReviewInput) => Promise<void>
    onClose: () => void
}

// O cliente dá a nota (obrigatória) e o comentário (opcional) de um produto
export default function RateProductModal({
    productName,
    initial,
    onSave,
    onClose,
}: Props) {
    const [rating, setRating] = useState(initial?.rating ?? 0)
    const [comment, setComment] = useState(initial?.comment ?? '')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault()
        if (rating === 0 || saving) return
        setSaving(true)
        setError('')
        try {
            await onSave({ rating, comment: comment.trim() })
        } catch (err) {
            setError(errorMessage(err))
            setSaving(false)
        }
    }

    return (
        <Modal
            title="Avaliar produto"
            onClose={saving ? () => undefined : onClose}
        >
            <form
                onSubmit={handleSubmit}
                noValidate
            >
                <fieldset className="mb-5">
                    <legend className="mb-3 text-sm text-zinc-500">
                        O que você achou de{' '}
                        <strong className="text-app-green">
                            {productName}
                        </strong>
                        ?
                    </legend>
                    <div className="flex items-center justify-center gap-1">
                        {RATING_LABELS.map((label, i) => {
                            const star = i + 1
                            return (
                                <label
                                    key={star}
                                    className="relative cursor-pointer p-1"
                                >
                                    <input
                                        type="radio"
                                        name="rating"
                                        value={star}
                                        checked={rating === star}
                                        onChange={() => setRating(star)}
                                        aria-label={`${star} de 5: ${label}`}
                                        className="peer sr-only"
                                    />
                                    <StarIcon
                                        className={`peer-focus-visible:outline-app-green size-9 rounded transition-colors peer-focus-visible:outline-2 ${star <= rating ? 'text-app-warning fill-app-warning' : 'text-zinc-300'}`}
                                    />
                                </label>
                            )
                        })}
                    </div>
                    <p className="text-app-text-light mt-1 text-center text-xs">
                        {rating === 0
                            ? 'Escolha de 1 a 5 estrelas'
                            : RATING_LABELS[rating - 1]}
                    </p>
                </fieldset>
                <Field
                    label="Comentário (opcional)"
                    hint={`${comment.length}/${MAX_COMMENT} · Todos veem na página do produto, com o seu primeiro nome e a inicial do sobrenome.`}
                    className="mb-5"
                >
                    {(field) => (
                        <textarea
                            {...field}
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            rows={4}
                            maxLength={MAX_COMMENT}
                            placeholder="Conte como foi: sabor, temperatura, embalagem..."
                            className={`${inputClass()} resize-none`}
                        />
                    )}
                </Field>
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
                        disabled={saving}
                        className="flex-1 rounded-xl bg-zinc-100 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-200 disabled:opacity-50"
                    >
                        Voltar
                    </button>
                    <button
                        type="submit"
                        disabled={rating === 0 || saving}
                        className="bg-app-green hover:bg-app-green-light flex-1 rounded-xl py-2.5 text-sm font-medium text-white transition-colors disabled:opacity-50"
                    >
                        {saving ? 'Enviando...' : 'Enviar avaliação'}
                    </button>
                </div>
            </form>
        </Modal>
    )
}

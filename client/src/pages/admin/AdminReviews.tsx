import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import type { PanelReview } from '../../types'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import Pagination from '../../components/Pagination'
import StarRating from '../../components/StarRating'
import StoreReply from '../../components/StoreReply'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import {
    listPanelReviews,
    replyReview,
    setReviewHidden,
    type PanelReviewQuery,
} from '../../services/reviews'
import { formatDate } from '../../utils/orders'
import { formatReviewCount } from '../../utils/rating'

const PAGE_SIZE = 10
// mesmos limites da API
const MIN_REPLY = 2
const MAX_REPLY = 500

const UNANSWERED = 'unanswered'

const filterClass = (isActive: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
        isActive
            ? 'bg-app-green text-white'
            : 'bg-app-cream text-app-text-light hover:bg-app-cream-dark'
    }`

// Avaliações dos produtos da loja: a loja lê e responde; só o ADMIN da
// plataforma oculta uma avaliação ofensiva.
export default function AdminReviews() {
    const [searchParams, setSearchParams] = useSearchParams()
    const page = Math.min(
        10_000,
        Math.max(1, Math.floor(Number(searchParams.get('page'))) || 1)
    )
    const unanswered = searchParams.get('filter') === UNANSWERED

    const { storeId, store, isPlatformAdmin } = usePanelStore()
    const query: PanelReviewQuery = {
        storeId,
        ...(unanswered ? { unanswered } : {}),
        page,
        limit: PAGE_SIZE,
    }
    const { data, error, reload, mutate } = useRemoteData(
        `panel-reviews:${JSON.stringify(query)}`,
        (signal) => listPanelReviews(query, signal)
    )

    const show = (filter: string | null, target = 1) => {
        setSearchParams({
            ...(filter ? { filter } : {}),
            ...(target > 1 ? { page: String(target) } : {}),
        })
        window.scrollTo(0, 0)
    }

    // a avaliação respondida continua na lista até trocar de página ou de filtro
    const replaceReview = (saved: PanelReview) =>
        mutate((current) => ({
            ...current,
            items: current.items.map((review) =>
                review.id === saved.id ? saved : review
            ),
        }))

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="border-app-border flex flex-wrap items-center justify-between gap-4 border-b px-6 py-5">
                <div>
                    <h1 className="text-xl font-semibold text-zinc-900">
                        Avaliações
                    </h1>
                    <p className="text-app-text-light text-sm">
                        {data
                            ? `${formatReviewCount(data.total)}${unanswered ? ' sem resposta' : ''}`
                            : 'Carregando...'}
                    </p>
                </div>
                <div
                    role="group"
                    aria-label="Filtrar avaliações"
                    className="flex gap-2"
                >
                    <button
                        type="button"
                        aria-pressed={!unanswered}
                        onClick={() => show(null)}
                        className={filterClass(!unanswered)}
                    >
                        Todas
                    </button>
                    <button
                        type="button"
                        aria-pressed={unanswered}
                        onClick={() => show(UNANSWERED)}
                        className={filterClass(unanswered)}
                    >
                        Sem resposta
                    </button>
                </div>
            </div>
            {error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar as avaliações"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !data ? (
                <Loading />
            ) : data.items.length === 0 ? (
                <p className="px-6 py-8 text-center text-sm text-zinc-500">
                    {unanswered
                        ? 'Nenhuma avaliação esperando resposta.'
                        : 'Nenhuma avaliação ainda. O cliente avalia depois de receber o pedido.'}
                </p>
            ) : (
                <>
                    <ul className="divide-app-border divide-y">
                        {data.items.map((review) => (
                            <ReviewItem
                                key={review.id}
                                review={review}
                                storeName={store?.name ?? 'a loja'}
                                canHide={isPlatformAdmin}
                                onChanged={replaceReview}
                            />
                        ))}
                    </ul>
                    <Pagination
                        page={page}
                        totalPages={Math.ceil(data.total / PAGE_SIZE)}
                        onChange={(target) =>
                            show(unanswered ? UNANSWERED : null, target)
                        }
                        className="border-app-border border-t py-5"
                    />
                </>
            )}
        </div>
    )
}

interface ReviewItemProps {
    review: PanelReview
    storeName: string
    canHide: boolean
    onChanged: (review: PanelReview) => void
}

function ReviewItem({
    review,
    storeName,
    canHide,
    onChanged,
}: ReviewItemProps) {
    const [replying, setReplying] = useState(false)
    const [busy, setBusy] = useState(false)

    const handleToggleHidden = async () => {
        const hide = !review.hidden
        if (
            hide &&
            !window.confirm(
                'Ocultar esta avaliação? Ela sai da página do produto e da média. Dá para mostrar de novo depois.'
            )
        )
            return
        setBusy(true)
        try {
            onChanged(await setReviewHidden(review.id, hide))
            toast.success(
                hide ? 'Avaliação oculta' : 'Avaliação visível de novo'
            )
        } catch (err) {
            toast.error(errorMessage(err))
        } finally {
            setBusy(false)
        }
    }

    return (
        <li
            className={`px-4 py-5 sm:px-6 ${review.hidden ? 'bg-zinc-50/70' : ''}`}
        >
            <div className="flex items-start gap-3">
                <img
                    src={review.product.image}
                    alt=""
                    className="border-app-border size-12 shrink-0 rounded-lg border object-cover"
                />
                <div className="min-w-0 flex-1">
                    <Link
                        to={`/products/${review.product.id}`}
                        className="text-sm font-medium text-zinc-900 hover:underline"
                    >
                        {review.product.name}
                    </Link>
                    <p className="text-app-text-light flex flex-wrap items-center gap-x-2 text-xs">
                        <StarRating
                            value={review.rating}
                            className="size-3.5"
                        />
                        <span>{review.author}</span>
                        <span>{formatDate(review.createdAt)}</span>
                        {review.hidden && (
                            <span className="rounded-full bg-zinc-200 px-2 py-0.5 font-medium text-zinc-600">
                                Oculta pela plataforma
                            </span>
                        )}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-line text-zinc-700">
                        {review.comment || (
                            <span className="text-zinc-400">
                                Sem comentário.
                            </span>
                        )}
                    </p>
                    {review.reply && !replying && (
                        <StoreReply
                            storeName={storeName}
                            reply={review.reply}
                        />
                    )}
                    {replying ? (
                        <ReplyForm
                            review={review}
                            onSaved={(saved) => {
                                onChanged(saved)
                                setReplying(false)
                            }}
                            onCancel={() => setReplying(false)}
                        />
                    ) : (
                        <div className="mt-3 flex flex-wrap gap-4 text-sm font-medium">
                            <button
                                type="button"
                                onClick={() => setReplying(true)}
                                className="text-app-green hover:underline"
                            >
                                {review.reply ? 'Editar resposta' : 'Responder'}
                            </button>
                            {canHide && (
                                <button
                                    type="button"
                                    onClick={handleToggleHidden}
                                    disabled={busy}
                                    className="text-red-700 hover:underline disabled:opacity-50"
                                >
                                    {review.hidden
                                        ? 'Mostrar de novo'
                                        : 'Ocultar'}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </li>
    )
}

interface ReplyFormProps {
    review: PanelReview
    onSaved: (review: PanelReview) => void
    onCancel: () => void
}

function ReplyForm({ review, onSaved, onCancel }: ReplyFormProps) {
    const [text, setText] = useState(review.reply?.text ?? '')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const trimmed = text.trim()

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault()
        if (trimmed.length < MIN_REPLY || saving) return
        setSaving(true)
        setError('')
        try {
            const saved = await replyReview(review.id, trimmed)
            toast.success('Resposta publicada')
            onSaved(saved)
        } catch (err) {
            setError(errorMessage(err))
            setSaving(false)
        }
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="mt-3"
        >
            <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                maxLength={MAX_REPLY}
                autoFocus
                aria-label={`Resposta para ${review.author}`}
                placeholder="Escreva a resposta da loja..."
                className="border-app-border focus:border-app-green w-full resize-none rounded-xl border px-4 py-3 text-sm outline-none"
            />
            <p className="mt-1 text-xs text-zinc-400">
                {text.length}/{MAX_REPLY} · Todos veem a resposta na página do
                produto.
            </p>
            {error && (
                <p
                    role="alert"
                    className="mt-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700"
                >
                    {error}
                </p>
            )}
            <div className="mt-3 flex gap-2">
                <button
                    type="submit"
                    disabled={trimmed.length < MIN_REPLY || saving}
                    className="bg-app-green rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-950 disabled:opacity-50"
                >
                    {saving ? 'Publicando...' : 'Publicar resposta'}
                </button>
                <button
                    type="button"
                    onClick={onCancel}
                    disabled={saving}
                    className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-200 disabled:opacity-50"
                >
                    Cancelar
                </button>
            </div>
        </form>
    )
}

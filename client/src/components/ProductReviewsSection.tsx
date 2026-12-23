import { useRef } from 'react'
import type { ProductReviews } from '../types'
import { errorMessage } from '../services/api'
import { formatDate } from '../utils/orders'
import { formatRating, formatReviewCount } from '../utils/rating'
import LoadError from './LoadError'
import Loading from './Loading'
import Pagination from './Pagination'
import StarRating from './StarRating'
import StoreReply from './StoreReply'

interface Props {
    storeName: string
    // undefined até a primeira página chegar
    reviews: ProductReviews | undefined
    error: unknown
    loading: boolean
    onRetry: () => void
    onPageChange: (page: number) => void
}

// Avaliações na página do produto: a média, quantas há em cada nota e os
// comentários com a resposta da loja
export default function ProductReviewsSection({
    storeName,
    reviews,
    error,
    loading,
    onRetry,
    onPageChange,
}: Props) {
    const sectionRef = useRef<HTMLElement>(null)

    const changePage = (page: number) => {
        onPageChange(page)
        sectionRef.current?.scrollIntoView({ behavior: 'smooth' })
    }

    return (
        <section
            ref={sectionRef}
            aria-labelledby="reviews-title"
            // no celular o cabeçalho fixo tem duas linhas
            className="mt-10 scroll-mt-32 md:scroll-mt-24"
        >
            <h2
                id="reviews-title"
                className="text-app-green mb-6 text-2xl font-semibold"
            >
                Avaliações dos clientes
            </h2>
            {error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar as avaliações"
                    message={errorMessage(error)}
                    onRetry={onRetry}
                />
            ) : !reviews ? (
                <Loading />
            ) : reviews.summary.count === 0 ? (
                <p className="text-app-text-light rounded-2xl bg-white/50 p-6 text-sm">
                    Este produto ainda não tem avaliações. Quem já recebeu pode
                    avaliar em Meus pedidos.
                </p>
            ) : (
                <div className="rounded-2xl bg-white/50 p-6 md:p-8">
                    <Summary summary={reviews.summary} />
                    <ul
                        aria-busy={loading}
                        className={`space-y-6 transition-opacity ${loading ? 'opacity-60' : ''}`}
                    >
                        {reviews.items.map((review) => (
                            <li
                                key={review.id}
                                className="flex gap-4"
                            >
                                <div
                                    aria-hidden
                                    className="bg-app-green/10 text-app-green flex-center size-10 shrink-0 rounded-full text-sm font-semibold"
                                >
                                    {review.author.charAt(0).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="flex flex-wrap items-center gap-x-2 text-sm">
                                        <span className="text-app-text font-semibold">
                                            {review.author}
                                        </span>
                                        <span className="text-app-text-light text-xs">
                                            {formatDate(review.createdAt)}
                                        </span>
                                    </p>
                                    <StarRating
                                        value={review.rating}
                                        className="size-3.5"
                                    />
                                    {review.comment && (
                                        <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-line text-zinc-600">
                                            {review.comment}
                                        </p>
                                    )}
                                    {review.reply && (
                                        <StoreReply
                                            storeName={storeName}
                                            reply={review.reply}
                                        />
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                    <Pagination
                        page={reviews.page}
                        totalPages={Math.ceil(reviews.total / reviews.limit)}
                        onChange={changePage}
                        className="mt-8"
                    />
                </div>
            )}
        </section>
    )
}

function Summary({ summary }: { summary: ProductReviews['summary'] }) {
    return (
        <div className="border-app-border mb-8 flex flex-col gap-8 border-b pb-8 md:flex-row">
            <div className="flex-center flex-col gap-1 md:min-w-[160px] lg:w-1/3">
                <span className="text-app-green text-5xl font-semibold">
                    {formatRating(summary.average)}
                </span>
                <StarRating value={summary.average} />
                <span className="text-app-text-light text-sm">
                    {formatReviewCount(summary.count)}
                </span>
            </div>
            <ul className="flex-1 space-y-2">
                {summary.stars.map(({ rating, count }) => (
                    <li
                        key={rating}
                        aria-label={`Nota ${rating}: ${formatReviewCount(count)}`}
                        className="flex items-center gap-3"
                    >
                        <span className="text-app-text-light w-8 text-right text-sm">
                            {rating} ★
                        </span>
                        <span className="bg-app-border h-2.5 flex-1 overflow-hidden rounded-full">
                            <span
                                className="bg-app-warning block h-full rounded-full"
                                style={{
                                    width: `${(count / summary.count) * 100}%`,
                                }}
                            />
                        </span>
                        <span className="text-app-text-light w-6 text-xs">
                            {count}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    )
}

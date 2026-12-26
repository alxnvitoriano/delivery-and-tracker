import { useState } from 'react'
import { StarIcon } from 'lucide-react'
import toast from 'react-hot-toast'
import type { Order, OwnReview, ReviewInput } from '../../types'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { listOwnReviews, saveReview } from '../../services/reviews'
import RateProductModal from '../RateProductModal'
import StarRating from '../StarRating'
import StoreReply from '../StoreReply'

interface RatedProduct {
    id: string
    name: string
    image: string
}

// No pedido entregue: o cliente avalia cada produto que recebeu
export default function OrderReviews({ order }: { order: Order }) {
    const { data, error, reload, mutate } = useRemoteData(
        `own-reviews:${order.id}`,
        (signal) => listOwnReviews(order.id, signal)
    )
    const [rating, setRating] = useState<RatedProduct | null>(null)

    // o produto que deixou de existir não pode mais ser avaliado; o que veio
    // duas vezes, com adicionais diferentes, é avaliado uma vez só
    const products: RatedProduct[] = []
    for (const { productId, name, image } of order.items) {
        if (productId === null) continue
        if (products.some((product) => product.id === productId)) continue
        products.push({ id: productId, name, image })
    }
    if (products.length === 0) return null

    const reviewOf = (productId: string) =>
        data?.find((review) => review.productId === productId)

    const handleSave = async (product: RatedProduct, input: ReviewInput) => {
        const saved = await saveReview(product.id, input)
        mutate((reviews) => [
            saved,
            ...reviews.filter((review) => review.productId !== product.id),
        ])
        setRating(null)
        toast.success('Obrigado pela avaliação!')
    }

    return (
        <div className="rounded-2xl bg-white p-5">
            <h2 className="text-app-green mb-1 flex items-center gap-2 text-sm font-semibold">
                <StarIcon className="size-4" />
                Avalie o que você recebeu
            </h2>
            {error !== undefined ? (
                <p
                    role="alert"
                    className="text-app-text-light text-sm"
                >
                    {errorMessage(error)}{' '}
                    <button
                        type="button"
                        onClick={reload}
                        className="text-app-green font-medium underline"
                    >
                        Tentar novamente
                    </button>
                </p>
            ) : (
                <ul
                    aria-busy={!data}
                    className="divide-app-border divide-y"
                >
                    {products.map((product) => (
                        <ProductRow
                            key={product.id}
                            product={product}
                            storeName={order.store.name}
                            review={reviewOf(product.id)}
                            loading={!data}
                            onRate={() => setRating(product)}
                        />
                    ))}
                </ul>
            )}
            {rating && (
                <RateProductModal
                    productName={rating.name}
                    initial={reviewOf(rating.id)}
                    onSave={(input) => handleSave(rating, input)}
                    onClose={() => setRating(null)}
                />
            )}
        </div>
    )
}

interface ProductRowProps {
    product: RatedProduct
    storeName: string
    review: OwnReview | undefined
    // sem saber se já avaliou, o botão espera
    loading: boolean
    onRate: () => void
}

function ProductRow({
    product,
    storeName,
    review,
    loading,
    onRate,
}: ProductRowProps) {
    return (
        <li className="py-4 last:pb-0">
            <div className="flex items-center gap-3">
                <img
                    src={product.image}
                    alt=""
                    className="size-12 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                    <p className="text-app-green truncate text-sm font-medium">
                        {product.name}
                    </p>
                    {review && (
                        <StarRating
                            value={review.rating}
                            className="size-3.5"
                        />
                    )}
                </div>
                <button
                    type="button"
                    onClick={onRate}
                    disabled={loading}
                    aria-label={`${review ? 'Mudar a avaliação de' : 'Avaliar'} ${product.name}`}
                    className={`shrink-0 rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
                        review
                            ? 'bg-app-cream text-app-green hover:bg-app-cream-dark'
                            : 'bg-app-orange hover:bg-app-orange-dark text-white'
                    }`}
                >
                    {review ? 'Mudar' : 'Avaliar'}
                </button>
            </div>
            {review?.comment && (
                <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-line text-zinc-600">
                    {review.comment}
                </p>
            )}
            {review?.hidden && (
                <p className="mt-2 text-xs text-zinc-500">
                    Ocultada pela plataforma: não aparece na página do produto.
                </p>
            )}
            {review?.reply && (
                <StoreReply
                    storeName={storeName}
                    reply={review.reply}
                />
            )}
        </li>
    )
}

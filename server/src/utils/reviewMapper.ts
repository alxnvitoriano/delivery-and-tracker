import type { RatingSummary, ReviewDetails } from '../repositories/ReviewRepository.js'

const RATINGS = [5, 4, 3, 2, 1]

interface ReviewReply {
    text: string
    at: Date
}

// Na página do produto, para qualquer visitante: sem o nome completo nem o id do cliente
export interface PublicReview {
    id: string
    author: string
    rating: number
    comment: string
    // null enquanto a loja não responde
    reply: ReviewReply | null
    createdAt: Date
}

// Para o próprio cliente (no pedido entregue e na cópia dos dados)
export interface OwnReview {
    productId: string
    productName: string
    rating: number
    comment: string
    reply: ReviewReply | null
    // ocultada pela plataforma: não aparece no produto nem conta na média
    hidden: boolean
    createdAt: Date
}

// No painel da loja
export interface PanelReview extends PublicReview {
    product: { id: string; name: string; image: string }
    hidden: boolean
}

export interface ProductReviewSummary extends RatingSummary {
    // da nota 5 para a 1
    stars: { rating: number; count: number }[]
}

// "Ana Maria Souza" vira "Ana S."
const authorName = ({ name, deletedAt }: ReviewDetails['user']): string => {
    if (deletedAt) return 'Conta excluída'
    const [first = '', ...rest] = name.trim().split(/\s+/)
    const last = rest[rest.length - 1]
    return last ? `${first} ${[...last][0].toUpperCase()}.` : first
}

const toReply = ({ reply, repliedAt }: ReviewDetails): ReviewReply | null =>
    repliedAt ? { text: reply, at: repliedAt } : null

export const toPublicReview = (review: ReviewDetails): PublicReview => ({
    id: review.id,
    author: authorName(review.user),
    rating: review.rating,
    comment: review.comment,
    reply: toReply(review),
    createdAt: review.createdAt,
})

export const toOwnReview = (review: ReviewDetails): OwnReview => ({
    productId: review.productId,
    productName: review.product.name,
    rating: review.rating,
    comment: review.comment,
    reply: toReply(review),
    hidden: review.hiddenAt !== null,
    createdAt: review.createdAt,
})

export const toPanelReview = (review: ReviewDetails): PanelReview => ({
    ...toPublicReview(review),
    product: { id: review.product.id, name: review.product.name, image: review.product.image },
    hidden: review.hiddenAt !== null,
})

export const toProductSummary = (counts: Map<number, number>): ProductReviewSummary => {
    const stars = RATINGS.map((rating) => ({ rating, count: counts.get(rating) ?? 0 }))
    const count = stars.reduce((sum, star) => sum + star.count, 0)
    const points = stars.reduce((sum, star) => sum + star.rating * star.count, 0)
    return { average: count === 0 ? 0 : points / count, count, stars }
}

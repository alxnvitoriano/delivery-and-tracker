import type {
    OwnReview,
    Paginated,
    PanelReview,
    ProductReviews,
    ReviewInput,
} from '../types'
import { request } from './api'

// Avaliações dos produtos. Ler as de um produto é público; só o cliente que
// recebeu o produto avalia; a loja responde; só o ADMIN oculta.

const REVIEWS_PER_PAGE = 5

export interface PanelReviewQuery {
    // o lojista só pode pedir a dele
    storeId: string
    // só as que a loja ainda não respondeu
    unanswered?: boolean
    page?: number
    limit?: number
}

const reviewPath = (id: string, action: string) =>
    `/reviews/${encodeURIComponent(id)}/${action}`

export const listProductReviews = (
    productId: string,
    page: number,
    signal?: AbortSignal
) =>
    request<ProductReviews>(
        `/products/${encodeURIComponent(productId)}/reviews`,
        {
            query: { page, limit: REVIEWS_PER_PAGE },
            optionalAuth: true,
            signal,
        }
    )

// cria a avaliação ou troca a que o cliente já tinha dado ao produto
export const saveReview = async (productId: string, input: ReviewInput) => {
    const data = await request<{ review: OwnReview }>(
        `/products/${encodeURIComponent(productId)}/review`,
        { method: 'PUT', body: input }
    )
    return data.review
}

// as do cliente para os produtos de um pedido dele
export const listOwnReviews = async (orderId: string, signal?: AbortSignal) => {
    const data = await request<{ reviews: OwnReview[] }>('/reviews/mine', {
        query: { orderId },
        signal,
    })
    return data.reviews
}

export const listPanelReviews = (
    query: PanelReviewQuery,
    signal?: AbortSignal
) =>
    request<Paginated<PanelReview>>('/reviews', {
        query: { ...query },
        signal,
    })

// responder de novo corrige a resposta anterior
export const replyReview = async (id: string, reply: string) => {
    const data = await request<{ review: PanelReview }>(
        reviewPath(id, 'reply'),
        { method: 'PUT', body: { reply } }
    )
    return data.review
}

export const setReviewHidden = async (id: string, hidden: boolean) => {
    const data = await request<{ review: PanelReview }>(
        reviewPath(id, 'visibility'),
        { method: 'PATCH', body: { hidden } }
    )
    return data.review
}

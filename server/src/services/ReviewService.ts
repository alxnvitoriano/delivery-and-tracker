import { Errors } from '../errors/AppError.js'
import type { OrderRepository } from '../repositories/OrderRepository.js'
import type { RatingSummary, ReviewDetails, ReviewRepository } from '../repositories/ReviewRepository.js'
import type { AuthUser } from '../types/auth.js'
import type { Clock } from '../utils/clock.js'
import { toProductSummary, type ProductReviewSummary } from '../utils/reviewMapper.js'
import { managesStore, panelStoreScope } from '../utils/storeAccess.js'
import {
    REVIEW_NOT_FOUND_MESSAGE,
    type ListReviewsQuery,
    type PageQuery,
    type SaveReviewInput,
} from '../validators/review.validator.js'
import type { ProductService } from './ProductService.js'

interface ReviewServiceDeps {
    reviews: ReviewRepository
    orders: OrderRepository
    products: ProductService
    clock: Clock
}

export interface ReviewPage extends PageQuery {
    items: ReviewDetails[]
    total: number
}

export interface ProductReviews extends ReviewPage {
    summary: ProductReviewSummary
    // a nota da loja: média de todos os produtos dela
    store: RatingSummary
}

// O cliente avalia o que recebeu; a loja responde, sem poder apagar; só a
// plataforma (ADMIN) oculta uma avaliação ofensiva.
export class ReviewService {
    constructor(private readonly deps: ReviewServiceDeps) {}

    // Página do produto: vale a mesma regra de quem pode ver o produto
    async listByProduct(productId: string, { page, limit }: PageQuery, viewer?: AuthUser): Promise<ProductReviews> {
        const { reviews, products } = this.deps
        const { store } = await products.getById(productId, viewer)
        const [{ items, total }, counts, storeSummary] = await Promise.all([
            reviews.list({ productId, visibleOnly: true, skip: (page - 1) * limit, take: limit }),
            reviews.countByRating(productId),
            reviews.storeSummary(store.id),
        ])
        return { items, total, page, limit, summary: toProductSummary(counts), store: storeSummary }
    }

    // Avaliar de novo o mesmo produto troca a nota e o comentário
    async save(productId: string, input: SaveReviewInput, viewer: AuthUser): Promise<ReviewDetails> {
        const { orders, reviews } = this.deps
        if (!(await orders.hasReceived(viewer.id, productId))) {
            throw Errors.invalidOperation('Só dá para avaliar um produto depois de recebê-lo.')
        }
        return reviews.save({ ...input, productId, userId: viewer.id })
    }

    // As do cliente para os produtos de um pedido dele
    async listOwn(orderId: string, viewer: AuthUser): Promise<ReviewDetails[]> {
        const order = await this.deps.orders.findById(orderId)
        if (!order || order.userId !== viewer.id) throw Errors.notFound('Pedido não encontrado.')
        const productIds = order.items.flatMap((item) => (item.productId === null ? [] : [item.productId]))
        return this.deps.reviews.listByUser(viewer.id, productIds)
    }

    // Painel: o LOJISTA vê as da loja dele; o ADMIN, as da loja pedida ou todas
    async listForPanel({ page, limit, storeId, unanswered }: ListReviewsQuery, viewer: AuthUser): Promise<ReviewPage> {
        const { items, total } = await this.deps.reviews.list({
            storeId: panelStoreScope(viewer, storeId),
            unanswered,
            skip: (page - 1) * limit,
            take: limit,
        })
        return { items, total, page, limit }
    }

    // Uma resposta por avaliação; responder de novo corrige a anterior
    async reply(id: string, reply: string, viewer: AuthUser): Promise<ReviewDetails> {
        const review = await this.deps.reviews.findById(id)
        if (!review || !managesStore(viewer, review.product.storeId)) throw Errors.notFound(REVIEW_NOT_FOUND_MESSAGE)
        return this.deps.reviews.reply(id, reply, this.deps.clock())
    }

    async setHidden(id: string, hidden: boolean): Promise<ReviewDetails> {
        const review = await this.deps.reviews.findById(id)
        if (!review) throw Errors.notFound(REVIEW_NOT_FOUND_MESSAGE)
        if ((review.hiddenAt !== null) === hidden) return review
        return this.deps.reviews.setHidden(id, hidden ? this.deps.clock() : null)
    }
}

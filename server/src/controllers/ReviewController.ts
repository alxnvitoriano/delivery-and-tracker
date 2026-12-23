import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { ReviewService } from '../services/ReviewService.js'
import { sendSuccess } from '../utils/response.js'
import { toOwnReview, toPanelReview, toPublicReview } from '../utils/reviewMapper.js'
import { validateProductId } from '../validators/product.validator.js'
import {
    validateListReviewsQuery,
    validateOwnReviewsQuery,
    validateProductReviewsQuery,
    validateReply,
    validateReviewId,
    validateReviewVisibility,
    validateSaveReview,
} from '../validators/review.validator.js'

export class ReviewController {
    constructor(private readonly reviewService: ReviewService) {}

    // GET /api/products/:id/reviews?page=&limit= (público)
    listByProduct = async (req: Request, res: Response): Promise<void> => {
        const id = validateProductId(req.params.id)
        const result = await this.reviewService.listByProduct(id, validateProductReviewsQuery(req.query), req.user)
        sendSuccess(res, 200, { ...result, items: result.items.map(toPublicReview) })
    }

    // PUT /api/products/:id/review (CLIENTE que recebeu o produto)
    save = async (req: Request, res: Response): Promise<void> => {
        const id = validateProductId(req.params.id)
        const review = await this.reviewService.save(id, validateSaveReview(req.body), getAuthUser(req))
        sendSuccess(res, 200, { review: toOwnReview(review) })
    }

    // GET /api/reviews/mine?orderId= (CLIENTE dono do pedido)
    listOwn = async (req: Request, res: Response): Promise<void> => {
        const { orderId } = validateOwnReviewsQuery(req.query)
        const reviews = await this.reviewService.listOwn(orderId, getAuthUser(req))
        sendSuccess(res, 200, { reviews: reviews.map(toOwnReview) })
    }

    // GET /api/reviews?storeId=&unanswered=&page=&limit= (ADMIN ou LOJISTA)
    list = async (req: Request, res: Response): Promise<void> => {
        const result = await this.reviewService.listForPanel(validateListReviewsQuery(req.query), getAuthUser(req))
        sendSuccess(res, 200, { ...result, items: result.items.map(toPanelReview) })
    }

    // PUT /api/reviews/:id/reply (ADMIN ou LOJISTA da loja do produto)
    reply = async (req: Request, res: Response): Promise<void> => {
        const id = validateReviewId(req.params.id)
        const review = await this.reviewService.reply(id, validateReply(req.body).reply, getAuthUser(req))
        sendSuccess(res, 200, { review: toPanelReview(review) })
    }

    // PATCH /api/reviews/:id/visibility (ADMIN)
    changeVisibility = async (req: Request, res: Response): Promise<void> => {
        const id = validateReviewId(req.params.id)
        const review = await this.reviewService.setHidden(id, validateReviewVisibility(req.body).hidden)
        sendSuccess(res, 200, { review: toPanelReview(review) })
    }
}

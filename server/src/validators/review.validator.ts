import { Errors } from '../errors/AppError.js'
import { InputReader, type StringRule } from './InputReader.js'
import { ID_RULE, UUID_PATTERN } from './rules.js'

const COMMENT_RULE: StringRule = { max: 500, allowEmpty: true, multiline: true }
const REPLY_RULE: StringRule = { min: 2, max: 500, multiline: true }
const RATING_RANGE = { min: 1, max: 5 }

export const REVIEW_NOT_FOUND_MESSAGE = 'Avaliação não encontrada.'

export interface SaveReviewInput {
    rating: number
    comment: string
}

export interface PageQuery {
    page: number
    limit: number
}

export interface ListReviewsQuery extends PageQuery {
    storeId?: string
    // só as que esperam a resposta da loja
    unanswered: boolean
}

export const validateReviewId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound(REVIEW_NOT_FOUND_MESSAGE)
    return id
}

const readPage = (reader: InputReader): PageQuery => ({
    page: reader.optionalIntegerString('page', { min: 1, max: 10_000 }) ?? 1,
    limit: reader.optionalIntegerString('limit', { min: 1, max: 50 }) ?? 10,
})

// GET /api/products/:id/reviews?page=&limit=
export const validateProductReviewsQuery = (query: unknown): PageQuery => {
    const reader = new InputReader(query, ['page', 'limit'])
    const input = readPage(reader)
    reader.finish()
    return input
}

// PUT /api/products/:id/review
export const validateSaveReview = (body: unknown): SaveReviewInput => {
    const reader = new InputReader(body, ['rating', 'comment'])
    const input: SaveReviewInput = {
        rating: reader.requiredInteger('rating', RATING_RANGE),
        comment: reader.optionalString('comment', COMMENT_RULE) ?? '',
    }
    reader.finish()
    return input
}

// GET /api/reviews/mine?orderId=
export const validateOwnReviewsQuery = (query: unknown): { orderId: string } => {
    const reader = new InputReader(query, ['orderId'])
    const input = { orderId: reader.requiredString('orderId', ID_RULE) }
    reader.finish()
    return input
}

// GET /api/reviews?storeId=&unanswered=&page=&limit=
export const validateListReviewsQuery = (query: unknown): ListReviewsQuery => {
    const reader = new InputReader(query, ['storeId', 'unanswered', 'page', 'limit'])
    const input: ListReviewsQuery = {
        storeId: reader.optionalString('storeId', ID_RULE),
        unanswered: reader.optionalBooleanString('unanswered') ?? false,
        ...readPage(reader),
    }
    reader.finish()
    return input
}

// PUT /api/reviews/:id/reply
export const validateReply = (body: unknown): { reply: string } => {
    const reader = new InputReader(body, ['reply'])
    const input = { reply: reader.requiredString('reply', REPLY_RULE) }
    reader.finish()
    return input
}

// PATCH /api/reviews/:id/visibility
export const validateReviewVisibility = (body: unknown): { hidden: boolean } => {
    const reader = new InputReader(body, ['hidden'])
    const input = { hidden: reader.requiredBoolean('hidden') }
    reader.finish()
    return input
}

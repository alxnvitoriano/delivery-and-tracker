import type { Prisma, PrismaClient, Review } from '../generated/prisma/client.js'

// a avaliação com quem escreveu e o produto avaliado
export interface ReviewDetails extends Review {
    user: { name: string; deletedAt: Date | null }
    product: { id: string; name: string; image: string; storeId: string }
}

export interface NewReviewData {
    userId: string
    productId: string
    rating: number
    comment: string
}

export interface ReviewListFilter {
    productId?: string
    // avaliações dos produtos de uma loja
    storeId?: string
    // só as que aparecem na página do produto
    visibleOnly?: boolean
    // só as visíveis que a loja ainda não respondeu
    unanswered?: boolean
    skip: number
    take: number
}

export interface RatingSummary {
    // 0 quando não há avaliação
    average: number
    count: number
}

export interface ReviewRepository {
    // Cria a avaliação do cliente para o produto ou troca a nota e o comentário
    // da que já existe (a resposta da loja e a ocultação ficam), e refaz a
    // média do produto na mesma transação.
    save(data: NewReviewData): Promise<ReviewDetails>
    findById(id: string): Promise<ReviewDetails | null>
    // mais recentes primeiro
    list(filter: ReviewListFilter): Promise<{ items: ReviewDetails[]; total: number }>
    // as de um cliente; com productIds, só as desses produtos
    listByUser(userId: string, productIds?: string[]): Promise<ReviewDetails[]>
    // quantas avaliações visíveis o produto tem em cada nota (nota -> quantidade)
    countByRating(productId: string): Promise<Map<number, number>>
    // média das avaliações visíveis de todos os produtos da loja
    storeSummary(storeId: string): Promise<RatingSummary>
    reply(id: string, reply: string, at: Date): Promise<ReviewDetails>
    // null volta a mostrar; também refaz a média do produto
    setHidden(id: string, hiddenAt: Date | null): Promise<ReviewDetails>
}

const REVIEW_DETAILS = {
    user: { select: { name: true, deletedAt: true } },
    product: { select: { id: true, name: true, image: true, storeId: true } },
} satisfies Prisma.ReviewInclude

const NEWEST_FIRST: Prisma.ReviewOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'asc' }]

// várias consultas na mesma transação: folga para a latência até a Neon
const TRANSACTION_OPTIONS = { timeout: 20_000 }

export class PrismaReviewRepository implements ReviewRepository {
    constructor(private readonly prisma: PrismaClient) {}

    save({ userId, productId, rating, comment }: NewReviewData) {
        return this.changeRating(productId, (tx) =>
            tx.review.upsert({
                where: { userId_productId: { userId, productId } },
                create: { userId, productId, rating, comment },
                update: { rating, comment },
                include: REVIEW_DETAILS,
            })
        )
    }

    findById(id: string) {
        return this.prisma.review.findUnique({ where: { id }, include: REVIEW_DETAILS })
    }

    async list({ skip, take, ...filter }: ReviewListFilter) {
        const where: Prisma.ReviewWhereInput = { productId: filter.productId }
        if (filter.storeId !== undefined) where.product = { storeId: filter.storeId }
        if (filter.visibleOnly || filter.unanswered) where.hiddenAt = null
        if (filter.unanswered) where.reply = ''
        const [items, total] = await Promise.all([
            this.prisma.review.findMany({ where, include: REVIEW_DETAILS, orderBy: NEWEST_FIRST, skip, take }),
            this.prisma.review.count({ where }),
        ])
        return { items, total }
    }

    listByUser(userId: string, productIds?: string[]) {
        return this.prisma.review.findMany({
            where: { userId, productId: productIds && { in: productIds } },
            include: REVIEW_DETAILS,
            orderBy: NEWEST_FIRST,
        })
    }

    async countByRating(productId: string) {
        const groups = await this.prisma.review.groupBy({
            by: ['rating'],
            where: { productId, hiddenAt: null },
            _count: { _all: true },
        })
        return new Map(groups.map((group) => [group.rating, group._count._all]))
    }

    storeSummary(storeId: string) {
        return summarize(this.prisma, { product: { storeId } })
    }

    reply(id: string, reply: string, at: Date) {
        return this.prisma.review.update({ where: { id }, data: { reply, repliedAt: at }, include: REVIEW_DETAILS })
    }

    async setHidden(id: string, hiddenAt: Date | null) {
        const { productId } = await this.prisma.review.findUniqueOrThrow({ where: { id }, select: { productId: true } })
        return this.changeRating(productId, (tx) =>
            tx.review.update({ where: { id }, data: { hiddenAt }, include: REVIEW_DETAILS })
        )
    }

    // Muda uma avaliação e refaz a média do produto. A trava na linha do produto
    // põe em fila as mudanças simultâneas: sem ela, duas avaliações ao mesmo
    // tempo fariam a média sem enxergar uma à outra.
    private changeRating(
        productId: string,
        change: (tx: Prisma.TransactionClient) => Promise<ReviewDetails>
    ): Promise<ReviewDetails> {
        return this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR NO KEY UPDATE`
            const review = await change(tx)
            const { average, count } = await summarize(tx, { productId })
            await tx.product.update({ where: { id: productId }, data: { rating: average, reviewCount: count } })
            return review
        }, TRANSACTION_OPTIONS)
    }
}

async function summarize(
    client: Pick<Prisma.TransactionClient, 'review'>,
    where: Prisma.ReviewWhereInput
): Promise<RatingSummary> {
    const { _avg, _count } = await client.review.aggregate({
        where: { ...where, hiddenAt: null },
        _avg: { rating: true },
        _count: { _all: true },
    })
    return { average: _avg.rating ?? 0, count: _count._all }
}

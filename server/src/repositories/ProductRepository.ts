import type { Prisma, PrismaClient, Product } from '../generated/prisma/client.js'
import type { ProductSort } from '../validators/product.validator.js'

export interface CreateProductData {
    name: string
    description: string
    priceCents: number
    originalPriceCents: number | null
    image: string
    category: string
    unit: string
    stock: number
    isOrganic: boolean
    isActive: boolean
    searchText: string
}

export type ProductUpdate = Partial<CreateProductData>

export interface ProductListFilter {
    category?: string
    // o produto precisa conter todas as palavras (já normalizadas) no searchText
    searchTerms: string[]
    minPriceCents?: number
    maxPriceCents?: number
    isOrganic?: boolean
    inStock?: boolean
    onSale?: boolean
    includeHidden: boolean
    sort: ProductSort
    skip: number
    take: number
}

export interface ProductRepository {
    create(data: CreateProductData): Promise<Product>
    findById(id: string): Promise<Product | null>
    list(filter: ProductListFilter): Promise<{ items: Product[]; total: number }>
    update(id: string, data: ProductUpdate): Promise<Product>
    count(): Promise<number>
}

// id no fim de cada ordenação: empates (mesmo preço, mesma data) ficam numa
// ordem estável, e a paginação não repete nem pula produtos
const ORDER_BY: Record<ProductSort, Prisma.ProductOrderByWithRelationInput[]> = {
    newest: [{ createdAt: 'desc' }, { id: 'asc' }],
    price_asc: [{ priceCents: 'asc' }, { id: 'asc' }],
    price_desc: [{ priceCents: 'desc' }, { id: 'asc' }],
    rating: [{ rating: 'desc' }, { reviewCount: 'desc' }, { id: 'asc' }],
}

export class PrismaProductRepository implements ProductRepository {
    constructor(private readonly prisma: PrismaClient) {}

    create(data: CreateProductData) {
        return this.prisma.product.create({ data })
    }

    findById(id: string) {
        return this.prisma.product.findUnique({ where: { id } })
    }

    async list({ sort, skip, take, ...filter }: ProductListFilter) {
        const where = toWhere(filter)
        const [items, total] = await this.prisma.$transaction([
            this.prisma.product.findMany({ where, orderBy: ORDER_BY[sort], skip, take }),
            this.prisma.product.count({ where }),
        ])
        return { items, total }
    }

    update(id: string, data: ProductUpdate) {
        return this.prisma.product.update({ where: { id }, data })
    }

    count() {
        return this.prisma.product.count()
    }
}

function toWhere(filter: Omit<ProductListFilter, 'sort' | 'skip' | 'take'>): Prisma.ProductWhereInput {
    const where: Prisma.ProductWhereInput = {
        category: filter.category,
        isOrganic: filter.isOrganic,
        priceCents: { gte: filter.minPriceCents, lte: filter.maxPriceCents },
        AND: filter.searchTerms.map((term) => ({ searchText: { contains: term } })),
    }
    if (!filter.includeHidden) where.isActive = true
    if (filter.inStock !== undefined) where.stock = filter.inStock ? { gt: 0 } : 0
    if (filter.onSale !== undefined) where.originalPriceCents = filter.onSale ? { not: null } : null
    return where
}

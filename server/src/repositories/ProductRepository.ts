import { StoreStatus } from '../enums/StoreStatus.js'
import type { Prisma, PrismaClient, Product } from '../generated/prisma/client.js'
import type { ProductSort } from '../validators/product.validator.js'

export interface CreateProductData {
    storeId: string
    name: string
    description: string
    priceCents: number
    originalPriceCents: number | null
    image: string
    unit: string
    stock: number
    isOrganic: boolean
    isActive: boolean
    searchText: string
}

export type ProductUpdate = Partial<Omit<CreateProductData, 'storeId'>>

// Uma palavra da busca, já normalizada. O produto casa com ela se a palavra
// aparece no searchText dele ou se a loja dele é de uma das categorias listadas.
export interface SearchTerm {
    text: string
    categories: string[]
}

export interface ProductListFilter {
    storeId?: string
    // categoria da loja
    category?: string
    // o produto precisa casar com todas as palavras
    searchTerms: SearchTerm[]
    minPriceCents?: number
    maxPriceCents?: number
    isOrganic?: boolean
    inStock?: boolean
    onSale?: boolean
    // inclui os produtos ocultos e os das lojas fora da vitrine (pendentes, suspensas)
    includeHidden: boolean
    sort: ProductSort
    skip: number
    take: number
}

export interface ProductRepository {
    create(data: CreateProductData): Promise<Product>
    findById(id: string): Promise<Product | null>
    // os que existirem, em qualquer ordem (cotação do carrinho)
    findManyByIds(ids: string[]): Promise<Product[]>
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
    // A → Z pelo searchText, que começa pelo nome em minúsculas e sem acentos.
    // Pela coluna name, a collation C do banco poria "Água" depois de "Zebra".
    // Limite: "Leite" e "Leite condensado" podem trocar de lugar, porque depois
    // do nome vem a descrição.
    name: [{ searchText: 'asc' }, { id: 'asc' }],
}

export class PrismaProductRepository implements ProductRepository {
    constructor(private readonly prisma: PrismaClient) {}

    create(data: CreateProductData) {
        return this.prisma.product.create({ data })
    }

    findById(id: string) {
        return this.prisma.product.findUnique({ where: { id } })
    }

    findManyByIds(ids: string[]) {
        return this.prisma.product.findMany({ where: { id: { in: ids } } })
    }

    async list({ sort, skip, take, ...filter }: ProductListFilter) {
        const where = toWhere(filter)
        // sem transação: ela não garantiria o mesmo retrato nas duas consultas e tem limite de espera
        const [items, total] = await Promise.all([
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

function toSearchCondition({ text, categories }: SearchTerm): Prisma.ProductWhereInput {
    const inText: Prisma.ProductWhereInput = { searchText: { contains: text } }
    return categories.length === 0 ? inText : { OR: [inText, { store: { category: { in: categories } } }] }
}

function toWhere(filter: Omit<ProductListFilter, 'sort' | 'skip' | 'take'>): Prisma.ProductWhereInput {
    const where: Prisma.ProductWhereInput = {
        storeId: filter.storeId,
        isOrganic: filter.isOrganic,
        priceCents: { gte: filter.minPriceCents, lte: filter.maxPriceCents },
        AND: filter.searchTerms.map(toSearchCondition),
    }
    const store: Prisma.StoreWhereInput = {}
    if (filter.category !== undefined) store.category = filter.category
    if (!filter.includeHidden) {
        where.isActive = true
        store.status = StoreStatus.ACTIVE
    }
    if (Object.keys(store).length > 0) where.store = store
    if (filter.inStock !== undefined) where.stock = filter.inStock ? { gt: 0 } : 0
    if (filter.onSale !== undefined) where.originalPriceCents = filter.onSale ? { not: null } : null
    return where
}

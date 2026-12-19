import { PRODUCT_CATEGORIES, type ProductCategory } from '../enums/ProductCategory.js'
import { Errors } from '../errors/AppError.js'
import { toSearchTerms } from '../utils/search.js'
import { InputReader, type MoneyRange, type StringRule } from './InputReader.js'
import { ID_RULE, IMAGE_URL_RULE, UUID_PATTERN } from './rules.js'

const PRODUCT_NAME_RULE: StringRule = { min: 2, max: 120, collapseSpaces: true }
const DESCRIPTION_RULE: StringRule = { max: 1000, allowEmpty: true }
const UNIT_RULE: StringRule = { min: 1, max: 20, collapseSpaces: true }
const SEARCH_RULE: StringRule = { max: 100 }
// preço de um produto: de R$ 0,01 a R$ 100.000,00
const PRICE_RANGE: MoneyRange = { minCents: 1, maxCents: 10_000_000 }
// filtro de preço da loja: aceita 0 como mínimo
const PRICE_FILTER_RANGE: MoneyRange = { minCents: 0, maxCents: 10_000_000 }
const STOCK_RANGE = { min: 0, max: 1_000_000 }

export const ORIGINAL_PRICE_MESSAGE = 'O preço original deve ser maior que o preço de venda.'

export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc', 'rating', 'name'] as const
export type ProductSort = (typeof PRODUCT_SORTS)[number]

// Campos que o admin envia. rating e reviewCount virão das avaliações.
const PRODUCT_FIELDS = [
    'name',
    'description',
    'price',
    'originalPrice',
    'image',
    'category',
    'unit',
    'stock',
    'isOrganic',
    'isActive',
] as const

export interface ListProductsQuery {
    // cardápio de uma loja; ausente lista todas as lojas ativas
    storeId?: string
    category?: ProductCategory
    // palavras da busca já normalizadas (sem acentos, minúsculas, no singular)
    searchTerms: string[]
    minPriceCents?: number
    maxPriceCents?: number
    isOrganic?: boolean
    inStock?: boolean
    onSale?: boolean
    // inclui os ocultos; só ADMIN pode pedir
    includeHidden: boolean
    sort: ProductSort
    page: number
    limit: number
}

export interface CreateProductInput {
    // ausente: a loja principal (transição até o painel do lojista)
    storeId?: string
    name: string
    description: string
    priceCents: number
    originalPriceCents: number | null
    image: string
    category: ProductCategory
    unit: string
    stock: number
    isOrganic: boolean
    isActive: boolean
}

// originalPriceCents: null tira o produto da promoção; ausente mantém o atual.
// O produto não muda de loja.
export type UpdateProductInput = Partial<Omit<CreateProductInput, 'storeId'>>

export const validateProductId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound('Produto não encontrado.')
    return id
}

// GET /api/products?storeId=&category=&search=&minPrice=&maxPrice=&organic=&inStock=&onSale=&includeHidden=&sort=&page=&limit=
export const validateListProductsQuery = (query: unknown): ListProductsQuery => {
    const reader = new InputReader(query, [
        'storeId',
        'category',
        'search',
        'minPrice',
        'maxPrice',
        'organic',
        'inStock',
        'onSale',
        'includeHidden',
        'sort',
        'page',
        'limit',
    ])

    const search = reader.optionalString('search', SEARCH_RULE)
    const searchTerms = search ? toSearchTerms(search) : []
    if (search && searchTerms.length === 0) reader.invalid('search', 'Use letras ou números na busca.')

    const minPriceCents = reader.optionalMoneyString('minPrice', PRICE_FILTER_RANGE)
    const maxPriceCents = reader.optionalMoneyString('maxPrice', PRICE_FILTER_RANGE)
    if (minPriceCents !== undefined && maxPriceCents !== undefined && minPriceCents > maxPriceCents) {
        reader.invalid('minPrice', 'Deve ser menor ou igual a maxPrice.')
    }

    const input: ListProductsQuery = {
        storeId: reader.optionalString('storeId', ID_RULE),
        category: reader.optionalOneOf('category', PRODUCT_CATEGORIES),
        searchTerms,
        minPriceCents,
        maxPriceCents,
        isOrganic: reader.optionalBooleanString('organic'),
        inStock: reader.optionalBooleanString('inStock'),
        onSale: reader.optionalBooleanString('onSale'),
        includeHidden: reader.optionalBooleanString('includeHidden') ?? false,
        sort: reader.optionalOneOf('sort', PRODUCT_SORTS) ?? 'newest',
        page: reader.optionalIntegerString('page', { min: 1, max: 10_000 }) ?? 1,
        limit: reader.optionalIntegerString('limit', { min: 1, max: 100 }) ?? 20,
    }
    reader.finish()
    return input
}

// POST /api/products: preços em reais no corpo (12.9 = R$ 12,90)
export const validateCreateProduct = (body: unknown): CreateProductInput => {
    const reader = new InputReader(body, [...PRODUCT_FIELDS, 'storeId'])
    const input: CreateProductInput = {
        storeId: reader.optionalString('storeId', ID_RULE),
        name: reader.requiredString('name', PRODUCT_NAME_RULE),
        description: reader.optionalString('description', DESCRIPTION_RULE) ?? '',
        priceCents: reader.requiredMoney('price', PRICE_RANGE),
        originalPriceCents: reader.nullableMoney('originalPrice', PRICE_RANGE) ?? null,
        image: reader.requiredString('image', IMAGE_URL_RULE),
        category: reader.requiredOneOf('category', PRODUCT_CATEGORIES),
        unit: reader.optionalString('unit', UNIT_RULE) ?? 'un',
        stock: reader.optionalInteger('stock', STOCK_RANGE) ?? 0,
        isOrganic: reader.optionalBoolean('isOrganic') ?? false,
        isActive: reader.optionalBoolean('isActive') ?? true,
    }
    if (input.originalPriceCents !== null && input.originalPriceCents <= input.priceCents) {
        reader.invalid('originalPrice', ORIGINAL_PRICE_MESSAGE)
    }
    reader.finish()
    return input
}

// PATCH /api/products/:id: só os campos enviados mudam. A regra do preço
// original depende dos valores atuais e é conferida no ProductService.
export const validateUpdateProduct = (body: unknown): UpdateProductInput => {
    const reader = new InputReader(body, PRODUCT_FIELDS)
    reader.requireAtLeastOne(PRODUCT_FIELDS)
    const input: UpdateProductInput = {
        name: reader.optionalString('name', PRODUCT_NAME_RULE),
        description: reader.optionalString('description', DESCRIPTION_RULE),
        priceCents: reader.optionalMoney('price', PRICE_RANGE),
        originalPriceCents: reader.nullableMoney('originalPrice', PRICE_RANGE),
        image: reader.optionalString('image', IMAGE_URL_RULE),
        category: reader.optionalOneOf('category', PRODUCT_CATEGORIES),
        unit: reader.optionalString('unit', UNIT_RULE),
        stock: reader.optionalInteger('stock', STOCK_RANGE),
        isOrganic: reader.optionalBoolean('isOrganic'),
        isActive: reader.optionalBoolean('isActive'),
    }
    reader.finish()
    return input
}

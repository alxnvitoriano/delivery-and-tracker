import type { Paginated, Product } from '../types'
import { request } from './api'

// Catálogo de produtos: /api/products. Listar e ver um produto são rotas
// públicas; criar e editar são só do ADMIN.

export type ProductSort =
    'newest' | 'price_asc' | 'price_desc' | 'rating' | 'name'

// limite máximo da API por página
export const MAX_PAGE_LIMIT = 100

export interface ProductQuery {
    category?: string
    // a API exige todas as palavras, sem diferenciar acentos nem maiúsculas
    search?: string
    // em reais, no formato "10" ou "10.50"
    minPrice?: string
    maxPrice?: string
    organic?: boolean
    // só os disponíveis (true) ou só os em falta (false)
    available?: boolean
    onSale?: boolean
    // inclui os ocultos; só quem cuida da loja pode pedir (o lojista, só a dele)
    includeHidden?: boolean
    // produtos de uma loja
    storeId?: string
    sort?: ProductSort
    page?: number
    limit?: number
}

// Campos que o painel envia. Preços em reais; originalPrice null tira a promoção.
export interface ProductInput {
    name: string
    description: string
    price: number
    originalPrice: number | null
    image: string
    unit: string
    isAvailable: boolean
    isOrganic: boolean
    isActive: boolean
}

export const listProducts = (query: ProductQuery, signal?: AbortSignal) =>
    request<Paginated<Product>>('/products', {
        query: { ...query },
        optionalAuth: true,
        signal,
    })

export const getProduct = async (id: string, signal?: AbortSignal) => {
    const data = await request<{ product: Product }>(
        `/products/${encodeURIComponent(id)}`,
        { optionalAuth: true, signal }
    )
    return data.product
}

// na loja informada (o lojista só pode criar na dele)
export const createProduct = async (input: ProductInput, storeId: string) => {
    const data = await request<{ product: Product }>('/products', {
        method: 'POST',
        body: { ...input, storeId },
    })
    return data.product
}

export const updateProduct = async (
    id: string,
    changes: Partial<ProductInput>
) => {
    const data = await request<{ product: Product }>(
        `/products/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: changes }
    )
    return data.product
}

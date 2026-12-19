import type { Product } from '../generated/prisma/client.js'

// Formato das respostas: valores em reais, como o front exibe
export interface PublicProduct {
    id: string
    // a loja dona do produto
    storeId: string
    name: string
    description: string
    price: number
    // preço "de", riscado na loja; nulo fora de promoção
    originalPrice: number | null
    // percentual de desconto arredondado; 0 fora de promoção
    discount: number
    image: string
    category: string
    unit: string
    stock: number
    isOrganic: boolean
    isActive: boolean
    rating: number
    reviewCount: number
    createdAt: Date
    updatedAt: Date
}

export interface ProductPage {
    items: Product[]
    total: number
    page: number
    limit: number
}

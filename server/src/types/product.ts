import type { Product, Store } from '../generated/prisma/client.js'

// o produto com a loja dele: a vitrine mostra de qual loja é e se ela está aberta
export interface ProductWithStore {
    product: Product
    store: Store
}

// a loja, como aparece em cada produto
export interface ProductStoreSummary {
    id: string
    slug: string
    name: string
    // fechada: dá para ver o produto, mas não para pedir
    isOpen: boolean
}

// Formato das respostas: valores em reais, como o front exibe
export interface PublicProduct {
    id: string
    // a loja dona do produto
    storeId: string
    store: ProductStoreSummary
    name: string
    description: string
    price: number
    // preço "de", riscado na loja; nulo fora de promoção
    originalPrice: number | null
    // percentual de desconto arredondado; 0 fora de promoção
    discount: number
    image: string
    // a da loja
    category: string
    unit: string
    // false: em falta; a página do produto abre, mas não dá para pedir
    isAvailable: boolean
    isOrganic: boolean
    isActive: boolean
    rating: number
    reviewCount: number
    createdAt: Date
    updatedAt: Date
}

export interface ProductPage {
    items: ProductWithStore[]
    total: number
    page: number
    limit: number
}

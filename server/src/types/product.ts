import type { Store } from '../generated/prisma/client.js'
import type { ProductDetails } from '../repositories/ProductRepository.js'

// o produto com a loja dele: a vitrine mostra de qual loja é e se ela está aberta
export interface ProductWithStore {
    product: ProductDetails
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

export interface PublicOption {
    id: string
    name: string
    // somado ao preço do produto; 0 quando não muda
    price: number
    // false: em falta; aparece, mas não dá para escolher
    isAvailable: boolean
}

// Grupo de adicionais: o cliente escolhe de minChoices a maxChoices opções
export interface PublicOptionGroup {
    id: string
    name: string
    // 0: o grupo é opcional
    minChoices: number
    maxChoices: number
    options: PublicOption[]
}

// no painel, o grupo diz também em quais produtos vale
export interface PanelOptionGroup extends PublicOptionGroup {
    storeId: string
    productIds: string[]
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
    // os obrigatórios primeiro; vazio quando o produto não tem adicionais
    optionGroups: PublicOptionGroup[]
    createdAt: Date
    updatedAt: Date
}

export interface ProductPage {
    items: ProductWithStore[]
    total: number
    page: number
    limit: number
}

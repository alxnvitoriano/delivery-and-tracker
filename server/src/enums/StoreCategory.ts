// Tipos de loja da vitrine. A categoria é da loja, e os produtos herdam a dela.
// Mesmos slugs e nomes de categoriesData no front (client/src/assets/assets.ts),
// onde ficam também os ícones.
export const STORE_CATEGORIES = ['restaurantes', 'lanchonetes', 'acaiterias'] as const

export type StoreCategory = (typeof STORE_CATEGORIES)[number]

// A busca também olha estes textos: "lanche" acha os produtos das lanchonetes
export const STORE_CATEGORY_SEARCH: Record<StoreCategory, string> = {
    restaurantes: 'Restaurantes',
    lanchonetes: 'Lanchonetes lanches',
    acaiterias: 'Açaiterias',
}

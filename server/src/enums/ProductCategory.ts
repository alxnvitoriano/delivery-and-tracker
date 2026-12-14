// Mesmos slugs e nomes de categoriesData no front (client/src/assets/assets.ts),
// onde ficam também as imagens de cada categoria.
export const PRODUCT_CATEGORIES = [
    'frutas-vegetais',
    'personal-care',
    'produtos-despensa',
    'confeitaria',
    'bebidas',
    'carne-frutosmar',
    'lanches',
    'comidas-congeladas',
    'cuidados-bebe',
    'laticinios-ovos',
] as const

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]

// A busca também olha estes nomes: "bebidas" acha os produtos da categoria Bebidas
export const PRODUCT_CATEGORY_NAMES: Record<ProductCategory, string> = {
    'frutas-vegetais': 'Frutas & Vegetais',
    'personal-care': 'Cuidados pessoais',
    'produtos-despensa': 'Produtos de despensa',
    confeitaria: 'Confeitaria',
    bebidas: 'Bebidas',
    'carne-frutosmar': 'Carne & frutos do mar',
    lanches: 'Lanches',
    'comidas-congeladas': 'Comidas congeladas',
    'cuidados-bebe': 'Cuidados de bebê',
    'laticinios-ovos': 'Laticínios & Ovos',
}

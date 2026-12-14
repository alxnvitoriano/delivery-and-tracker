// Mesmos slugs de categoriesData no front (client/src/assets/assets.ts), onde
// ficam os nomes e as imagens de cada categoria.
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

import { categoriesData } from '../assets/assets'

// Os slugs são os mesmos do server (PRODUCT_CATEGORIES); a API recusa outros.
const CATEGORY_NAMES = new Map(categoriesData.map((c) => [c.slug, c.name]))

export const isCategorySlug = (slug: string) => CATEGORY_NAMES.has(slug)

export const getCategoryName = (slug: string) =>
    CATEGORY_NAMES.get(slug) ?? 'Sem categoria'

import { categoriesData } from '../assets/assets'

const CATEGORY_NAMES = new Map(categoriesData.map((c) => [c.slug, c.name]))

export const isCategorySlug = (slug: string) => CATEGORY_NAMES.has(slug)

export const getCategoryName = (slug: string) =>
    CATEGORY_NAMES.get(slug) ?? 'Sem categoria'

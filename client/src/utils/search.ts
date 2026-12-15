import type { Category, Product } from '../types'
import type { ProductSort } from '../services/products'

// '' = mais relevantes: a API devolve os resultados e o front os reordena
export type SearchSort = '' | Exclude<ProductSort, 'newest'>

export const SORT_OPTIONS: { value: SearchSort; label: string }[] = [
    { value: '', label: 'Mais relevantes' },
    { value: 'price_asc', label: 'Preço: Menor → Maior' },
    { value: 'price_desc', label: 'Preço: Maior → Menor' },
    { value: 'rating', label: 'Maiores avaliações' },
    { value: 'name', label: 'A → Z' },
]

export const parseSort = (value: string | null): SearchSort =>
    SORT_OPTIONS.find((option) => option.value === value)?.value ?? ''

// ordem pedida à API; na relevância, qualquer ordem serve, pois o front reordena
export const toApiSort = (sort: SearchSort): ProductSort => sort || 'newest'

// Minúsculas, sem acentos e sem pontuação, como a busca do server:
// "Pão" e "pao" casam, e "coca-cola" vira "coca cola"
export const normalizeText = (text: string) =>
    text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()

// a busca precisa de ao menos uma letra ou número; senão a API recusa
export const hasSearchTerms = (query: string) => normalizeText(query) !== ''

interface SearchableFields {
    name: string
    nameWords: string[]
    category: string
    description: string
}

// peso do campo mais relevante em que o termo aparece; 0 = não aparece
const scoreTerm = (term: string, fields: SearchableFields) => {
    if (fields.name.startsWith(term)) return 6
    if (fields.nameWords.some((word) => word.startsWith(term))) return 4
    if (fields.name.includes(term)) return 3
    if (fields.category.includes(term)) return 2
    if (fields.description.includes(term)) return 1
    return 0
}

// "bananas" também pontua em "Banana", como na busca do server
const scoreTermOrSingular = (term: string, fields: SearchableFields) => {
    const score = scoreTerm(term, fields)
    if (score > 0 || term.length <= 3 || !term.endsWith('s')) return score
    return scoreTerm(term.slice(0, -1), fields)
}

/**
 * Reordena os resultados da API do mais para o menos relevante: o termo no
 * começo do nome vale mais que no meio do nome, que vale mais que na categoria
 * ou na descrição. A API já filtrou; aqui só se ordena.
 */
export const rankByRelevance = (
    products: Product[],
    query: string,
    categories: Pick<Category, 'slug' | 'name'>[]
): Product[] => {
    const terms = normalizeText(query).split(' ').filter(Boolean)
    const categoryNames = new Map(categories.map((c) => [c.slug, c.name]))

    return products
        .map((product) => {
            const name = normalizeText(product.name)
            const fields: SearchableFields = {
                name,
                nameWords: name.split(' '),
                category: normalizeText(
                    categoryNames.get(product.category) ?? product.category
                ),
                description: normalizeText(product.description),
            }
            const score = terms.reduce(
                (sum, term) => sum + scoreTermOrSingular(term, fields),
                0
            )
            return { product, score }
        })
        .sort(
            (a, b) => b.score - a.score || b.product.rating - a.product.rating
        )
        .map(({ product }) => product)
}

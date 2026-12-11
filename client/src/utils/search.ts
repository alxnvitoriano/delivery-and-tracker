import type { Category, Product } from '../types'

export type SearchSort = '' | 'price_asc' | 'price_desc' | 'rating' | 'name'

export const SORT_OPTIONS: { value: SearchSort; label: string }[] = [
    { value: '', label: 'Mais relevantes' },
    { value: 'price_asc', label: 'Preço: Menor → Maior' },
    { value: 'price_desc', label: 'Preço: Maior → Menor' },
    { value: 'rating', label: 'Maiores avaliações' },
    { value: 'name', label: 'A → Z' },
]

export const parseSort = (value: string | null): SearchSort =>
    SORT_OPTIONS.find((option) => option.value === value)?.value ?? ''

// minúsculas e sem acentos: "Pão" e "pao" casam
export const normalizeText = (text: string) =>
    text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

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

// "bananas" também encontra "Banana"
const scoreTermOrSingular = (term: string, fields: SearchableFields) => {
    const score = scoreTerm(term, fields)
    if (score > 0 || term.length <= 3 || !term.endsWith('s')) return score
    return scoreTerm(term.slice(0, -1), fields)
}

/**
 * Produtos que contêm todos os termos da busca (nome, categoria ou descrição),
 * do mais relevante para o menos relevante.
 */
export const searchProducts = (
    products: Product[],
    query: string,
    categories: Pick<Category, 'slug' | 'name'>[]
): Product[] => {
    const terms = normalizeText(query).split(/\s+/).filter(Boolean)
    if (terms.length === 0) return []

    const categoryNames = new Map(categories.map((c) => [c.slug, c.name]))

    return products
        .flatMap((product) => {
            const name = normalizeText(product.name)
            const fields: SearchableFields = {
                name,
                nameWords: name.split(/\s+/),
                category: normalizeText(
                    categoryNames.get(product.category) ?? product.category
                ),
                description: normalizeText(product.description),
            }

            let score = 0
            for (const term of terms) {
                const termScore = scoreTermOrSingular(term, fields)
                if (termScore === 0) return []
                score += termScore
            }
            return [{ product, score }]
        })
        .sort(
            (a, b) => b.score - a.score || b.product.rating - a.product.rating
        )
        .map(({ product }) => product)
}

// sem ordenação explícita, mantém a ordem de relevância da busca
export const sortProducts = (products: Product[], sort: SearchSort) => {
    const sorted = [...products]
    switch (sort) {
        case 'price_asc':
            return sorted.sort((a, b) => a.price - b.price)
        case 'price_desc':
            return sorted.sort((a, b) => b.price - a.price)
        case 'rating':
            return sorted.sort((a, b) => b.rating - a.rating)
        case 'name':
            return sorted.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
        default:
            return sorted
    }
}

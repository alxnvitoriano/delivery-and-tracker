import { STORE_CATEGORIES, STORE_CATEGORY_SEARCH, type StoreCategory } from '../enums/StoreCategory.js'

// Texto comparável na busca: minúsculas, sem acentos e só letras, números e
// espaços. "Pão de Queijo!" vira "pao de queijo", então quem digita "pao" acha.
export const normalizeSearchText = (value: string): string =>
    value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()

// Valor da coluna searchText de um produto
export const buildSearchText = (...parts: string[]): string => normalizeSearchText(parts.join(' '))

// "bananas" também acha "Banana": palavra com mais de 3 letras perde o "s"
// final. Isso só amplia a busca, pois o que contém "bananas" contém "banana".
const toSingular = (word: string): string => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word)

// Palavras da busca; o produto precisa conter todas, em qualquer ordem
export const toSearchTerms = (query: string): string[] =>
    normalizeSearchText(query).split(' ').filter(Boolean).map(toSingular)

const CATEGORY_SEARCH_TEXTS = STORE_CATEGORIES.map(
    (category) => [category, normalizeSearchText(STORE_CATEGORY_SEARCH[category])] as const,
)

// Categorias de loja cujo texto contém a palavra: "acai" aponta para Açaiterias
export const categoriesMatching = (term: string): StoreCategory[] =>
    CATEGORY_SEARCH_TEXTS.filter(([, text]) => text.includes(term)).map(([category]) => category)

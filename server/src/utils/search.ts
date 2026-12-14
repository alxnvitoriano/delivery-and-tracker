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

// Palavras da busca; o produto precisa conter todas, em qualquer ordem
export const toSearchTerms = (query: string): string[] => normalizeSearchText(query).split(' ').filter(Boolean)

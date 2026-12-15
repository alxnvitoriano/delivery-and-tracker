import type { Quote } from '../../types'
import { ApiError } from '../../services/api'

// Cotação do carrinho no checkout: os preços e o total que valem são os da API
export interface QuoteState {
    quote?: Quote
    loading: boolean
    // o que mudou em cada produto, pelo id ("Produto esgotado.", "Só restam 2 unidades.")
    problems: Record<string, string> | null
    // outro erro da cotação (server fora do ar, carrinho grande demais...)
    error: unknown
    retry: () => void
}

// 409 ITEMS_UNAVAILABLE traz a explicação de cada produto em details
export const quoteProblems = (error: unknown): Record<string, string> | null =>
    error instanceof ApiError && error.code === 'ITEMS_UNAVAILABLE'
        ? (error.details ?? {})
        : null

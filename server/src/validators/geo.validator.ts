import { Errors } from '../errors/AppError.js'

const QUERY_MIN = 3
const QUERY_MAX = 120

// GET /api/geo/cep/:zip: aceita "45930-000" ou "45930000"
export const validateZipParam = (value: unknown): string => {
    const digits = typeof value === 'string' ? value.replace(/\D/g, '') : ''
    if (digits.length !== 8) throw Errors.validation({ zip: 'O CEP tem 8 dígitos.' })
    return digits
}

// GET /api/geo/search?q=: o que a pessoa digitou (rua, número, bairro)
export const validateSearchQuery = (value: unknown): string => {
    const query = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
    if (query.length < QUERY_MIN) {
        throw Errors.validation({ q: `Digite pelo menos ${QUERY_MIN} letras do endereço.` })
    }
    if (query.length > QUERY_MAX) throw Errors.validation({ q: `Use até ${QUERY_MAX} caracteres.` })
    return query
}

import { ApiError } from '../services/api'

// Apoio aos formulários que usam o Field (components/FormField.tsx)

export const inputClass = (error?: string) =>
    `w-full rounded-xl border bg-white px-4 py-2.5 text-sm outline-none ${
        error ? 'border-app-error' : 'border-app-border focus:border-app-green'
    }`

// link de imagem, como a API aceita
export const isHttpUrl = (value: string) =>
    /^https?:\/\/\S+$/i.test(value.trim())

// erros de validação da API que pertencem aos campos do formulário
export const fieldErrorsFrom = <K extends string>(
    error: unknown,
    fields: readonly K[]
): Partial<Record<K, string>> => {
    if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR')
        return {}
    const errors: Partial<Record<K, string>> = {}
    for (const field of fields) {
        const message = error.details?.[field]
        if (message) errors[field] = message
    }
    return errors
}

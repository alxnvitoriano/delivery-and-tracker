import { Errors, type ErrorDetails } from '../errors/AppError.js'

export interface StringRule {
    min?: number
    max: number
    pattern?: RegExp
    patternMessage?: string
    // troca sequências de espaços por um só (nomes)
    collapseSpaces?: boolean
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
// limite do bcrypt: bytes além de 72 são ignorados no hash
const PASSWORD_MAX_BYTES = 72
const PASSWORD_MIN_LENGTH = 8
const MISSING_FIELDS_MESSAGE = 'Por favor, preencha todos os campos!'

// Lê um corpo (ou query) desconhecido de forma tipada.
// - Rejeita campos fora da lista permitida (ex.: "role" no cadastro público).
// - Normaliza: remove caracteres de controle, apara espaços, e-mail em minúsculas.
// - Acumula todos os erros e lança um único 400 em finish().
// Os métodos "required*" devolvem um valor neutro quando há erro; esse valor
// nunca chega ao service, porque finish() lança antes.
export class InputReader {
    private readonly data: Record<string, unknown>
    private readonly errors: ErrorDetails = {}
    private missingRequired = false

    constructor(input: unknown, allowedFields: readonly string[]) {
        if (!isPlainObject(input)) {
            this.data = {}
            this.errors.body = 'O corpo da requisição deve ser um objeto JSON.'
            return
        }
        this.data = input
        for (const key of Object.keys(input)) {
            if (!allowedFields.includes(key)) this.errors[key] = 'Campo não permitido.'
        }
    }

    requiredString(field: string, rule: StringRule): string {
        return this.readString(field, rule, true) ?? ''
    }

    optionalString(field: string, rule: StringRule): string | undefined {
        return this.readString(field, rule, false)
    }

    requiredEmail(field: string): string {
        const value = this.readString(field, { max: 254 }, true)
        if (value === undefined) return ''
        const email = value.toLowerCase()
        if (!EMAIL_PATTERN.test(email)) {
            this.fail(field, 'E-mail inválido.')
            return ''
        }
        return email
    }

    // Senhas não são aparadas nem alteradas: espaços fazem parte da senha.
    requiredPassword(field: string, { enforcePolicy }: { enforcePolicy: boolean }): string {
        const raw = this.data[field]
        if (raw === undefined || raw === null || raw === '') {
            this.missing(field)
            return ''
        }
        if (typeof raw !== 'string') {
            this.fail(field, 'Deve ser um texto.')
            return ''
        }
        if (Buffer.byteLength(raw, 'utf8') > PASSWORD_MAX_BYTES) {
            this.fail(field, `A senha deve ter no máximo ${PASSWORD_MAX_BYTES} caracteres.`)
            return ''
        }
        if (enforcePolicy) {
            if (raw.length < PASSWORD_MIN_LENGTH) {
                this.fail(field, `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
                return ''
            }
            if (!/\p{L}/u.test(raw) || !/\d/.test(raw)) {
                this.fail(field, 'A senha deve conter letras e números.')
                return ''
            }
        }
        return raw
    }

    requiredBoolean(field: string): boolean {
        const raw = this.data[field]
        if (raw === undefined || raw === null) {
            this.missing(field)
            return false
        }
        if (typeof raw !== 'boolean') {
            this.fail(field, 'Deve ser true ou false.')
            return false
        }
        return raw
    }

    requiredOneOf<T extends string>(field: string, values: readonly T[]): T {
        const value = this.readOneOf(field, values, true)
        return value ?? values[0]
    }

    optionalOneOf<T extends string>(field: string, values: readonly T[]): T | undefined {
        return this.readOneOf(field, values, false)
    }

    // Para query string: "true" | "false"
    optionalBooleanString(field: string): boolean | undefined {
        const value = this.readOneOf(field, ['true', 'false'] as const, false)
        return value === undefined ? undefined : value === 'true'
    }

    // Para query string: inteiro dentro do intervalo
    optionalIntegerString(field: string, range: { min: number; max: number }): number | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === '') return undefined
        const parsed = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : Number.NaN
        if (!Number.isInteger(parsed) || parsed < range.min || parsed > range.max) {
            this.fail(field, `Deve ser um número inteiro entre ${range.min} e ${range.max}.`)
            return undefined
        }
        return parsed
    }

    // Para atualizações parciais: exige que ao menos um dos campos tenha vindo.
    requireAtLeastOne(fields: readonly string[]): void {
        if (!fields.some((field) => this.data[field] !== undefined)) {
            this.errors.body ??= `Informe ao menos um destes campos: ${fields.join(', ')}.`
        }
    }

    finish(): void {
        if (Object.keys(this.errors).length === 0) return
        throw Errors.validation({ ...this.errors }, this.missingRequired ? MISSING_FIELDS_MESSAGE : undefined)
    }

    private readString(field: string, rule: StringRule, required: boolean): string | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
            if (required) this.missing(field)
            return undefined
        }
        if (typeof raw !== 'string') {
            this.fail(field, 'Deve ser um texto.')
            return undefined
        }

        let value = raw.replace(CONTROL_CHARS, '').trim()
        if (rule.collapseSpaces) value = value.replace(/\s+/g, ' ')

        if (rule.min !== undefined && value.length < rule.min) {
            this.fail(field, `Deve ter pelo menos ${rule.min} caracteres.`)
            return undefined
        }
        if (value.length > rule.max) {
            this.fail(field, `Deve ter no máximo ${rule.max} caracteres.`)
            return undefined
        }
        if (rule.pattern && !rule.pattern.test(value)) {
            this.fail(field, rule.patternMessage ?? 'Formato inválido.')
            return undefined
        }
        return value
    }

    private readOneOf<T extends string>(field: string, values: readonly T[], required: boolean): T | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === null || raw === '') {
            if (required) this.missing(field)
            return undefined
        }
        const match = values.find((value) => value === raw)
        if (match === undefined) {
            this.fail(field, `Valor inválido. Use: ${values.join(', ')}.`)
            return undefined
        }
        return match
    }

    private missing(field: string): void {
        this.missingRequired = true
        this.fail(field, 'Campo obrigatório.')
    }

    private fail(field: string, message: string): void {
        this.errors[field] ??= message
    }
}

// Aceita objetos literais e os de protótipo nulo (como o req.query do Express).
function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
    const proto: unknown = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
}

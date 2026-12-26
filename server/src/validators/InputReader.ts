import { Errors, type ErrorDetails } from '../errors/AppError.js'

export interface StringRule {
    min?: number
    max: number
    pattern?: RegExp
    patternMessage?: string
    // troca sequências de espaços por um só (nomes)
    collapseSpaces?: boolean
    // mantém as quebras de linha (comentários); sem isso elas são removidas
    multiline?: boolean
    // aceita "" como valor (ex.: apagar uma descrição) em vez de tratar como ausente
    allowEmpty?: boolean
}

// Faixa em centavos para valores em reais
export interface MoneyRange {
    minCents: number
    maxCents: number
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g
const CONTROL_CHARS_EXCEPT_NEWLINE = /[\u0000-\u0009\u000B-\u001F\u007F]/g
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

    optionalBoolean(field: string): boolean | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === null) return undefined
        if (typeof raw !== 'boolean') {
            this.fail(field, 'Deve ser true ou false.')
            return undefined
        }
        return raw
    }

    // Inteiro vindo do JSON (o número em si, não texto)
    optionalInteger(field: string, range: { min: number; max: number }): number | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === null) return undefined
        if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < range.min || raw > range.max) {
            this.fail(field, `Deve ser um número inteiro entre ${range.min} e ${range.max}.`)
            return undefined
        }
        return raw
    }

    requiredInteger(field: string, range: { min: number; max: number }): number {
        if (this.data[field] === undefined || this.data[field] === null) {
            this.missing(field)
            return range.min
        }
        return this.optionalInteger(field, range) ?? range.min
    }

    // Número com casas decimais vindo do JSON (ex.: latitude); null apaga o valor
    nullableNumber(field: string, range: { min: number; max: number }): number | null | undefined {
        const raw = this.data[field]
        if (raw === undefined) return undefined
        if (raw === null) return null
        if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < range.min || raw > range.max) {
            this.fail(field, `Deve ser um número entre ${range.min} e ${range.max}.`)
            return undefined
        }
        return raw
    }

    requiredNumber(field: string, range: { min: number; max: number }): number {
        if (this.data[field] === undefined || this.data[field] === null) {
            this.missing(field)
            return range.min
        }
        return this.nullableNumber(field, range) ?? range.min
    }

    // Lista de objetos: cada item é lido por readItem com um leitor próprio, e
    // os erros voltam com o caminho do item ("items.0.quantity").
    requiredList<T>(
        field: string,
        size: { min: number; max: number },
        allowedFields: readonly string[],
        readItem: (item: InputReader) => T
    ): T[] {
        const raw = this.data[field]
        if (raw === undefined || raw === null) {
            this.missing(field)
            return []
        }
        if (!Array.isArray(raw)) {
            this.fail(field, 'Deve ser uma lista.')
            return []
        }
        if (raw.length < size.min || raw.length > size.max) {
            this.fail(field, `Deve ter de ${size.min} a ${size.max} itens.`)
            return []
        }
        return raw.map((entry: unknown, index) => {
            const reader = new InputReader(entry, allowedFields)
            const value = readItem(reader)
            for (const [key, message] of Object.entries(reader.errors)) {
                if (key === 'body') this.fail(`${field}.${index}`, 'Deve ser um objeto.')
                else this.fail(`${field}.${index}.${key}`, message)
            }
            if (reader.missingRequired) this.missingRequired = true
            return value
        })
    }

    // Lista de textos sem repetição (ex.: ids)
    optionalStringList(field: string, max: number, rule: StringRule): string[] | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === null) return undefined
        if (!Array.isArray(raw)) {
            this.fail(field, 'Deve ser uma lista.')
            return []
        }
        if (raw.length > max) {
            this.fail(field, `Deve ter no máximo ${max} itens.`)
            return []
        }
        const values = raw.map((entry: unknown, index) => {
            const reader = new InputReader({ value: entry }, ['value'])
            const value = reader.requiredString('value', rule)
            if (reader.errors.value) this.fail(`${field}.${index}`, reader.errors.value)
            return value
        })
        if (new Set(values).size !== values.length) this.fail(field, 'A lista tem valores repetidos.')
        return values
    }

    // Objeto aninhado opcional; os erros dos campos dele saem como "campo.subcampo"
    optionalObject<T>(field: string, allowedFields: readonly string[], readObject: (reader: InputReader) => T): T | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === null) return undefined
        const reader = new InputReader(raw, allowedFields)
        const value = readObject(reader)
        for (const [key, message] of Object.entries(reader.errors)) {
            if (key === 'body') this.fail(field, 'Deve ser um objeto.')
            else this.fail(`${field}.${key}`, message)
        }
        if (reader.missingRequired) this.missingRequired = true
        return value
    }

    // Dinheiro em reais vindo do JSON (12.9 = R$ 12,90); devolve centavos inteiros
    requiredMoney(field: string, range: MoneyRange): number {
        return this.readMoney(field, range, true) ?? 0
    }

    optionalMoney(field: string, range: MoneyRange): number | undefined {
        return this.readMoney(field, range, false)
    }

    // Como optionalMoney, mas aceitando null para apagar o valor
    nullableMoney(field: string, range: MoneyRange): number | null | undefined {
        if (this.data[field] === null) return null
        return this.readMoney(field, range, false)
    }

    // Para query string: valor em reais ("12" ou "12.90"); devolve centavos
    optionalMoneyString(field: string, range: MoneyRange): number | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === '') return undefined
        if (typeof raw !== 'string' || !/^\d{1,9}(\.\d{1,2})?$/.test(raw)) {
            this.fail(field, 'Use um valor em reais, como 12 ou 12.90.')
            return undefined
        }
        return this.checkMoneyRange(field, Math.round(Number(raw) * 100), range)
    }

    // Regra que envolve mais de um campo, conferida por quem usa o leitor
    invalid(field: string, message: string): void {
        this.fail(field, message)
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

    private readMoney(field: string, range: MoneyRange, required: boolean): number | undefined {
        const raw = this.data[field]
        if (raw === undefined || raw === null) {
            if (required) this.missing(field)
            return undefined
        }
        if (typeof raw !== 'number' || !Number.isFinite(raw)) {
            this.fail(field, 'Deve ser um número.')
            return undefined
        }
        const cents = Math.round(raw * 100)
        if (Math.abs(raw * 100 - cents) > 1e-6) {
            this.fail(field, 'Use no máximo 2 casas decimais.')
            return undefined
        }
        return this.checkMoneyRange(field, cents, range)
    }

    private checkMoneyRange(field: string, cents: number, { minCents, maxCents }: MoneyRange): number | undefined {
        if (cents < minCents || cents > maxCents) {
            this.fail(field, `Deve estar entre ${minCents / 100} e ${maxCents / 100}.`)
            return undefined
        }
        return cents
    }

    private readString(field: string, rule: StringRule, required: boolean): string | undefined {
        const raw = this.data[field]
        if (rule.allowEmpty && typeof raw === 'string' && raw.trim() === '') return ''
        if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
            if (required) this.missing(field)
            return undefined
        }
        if (typeof raw !== 'string') {
            this.fail(field, 'Deve ser um texto.')
            return undefined
        }

        let value = (rule.multiline ? cleanLines(raw) : raw.replace(CONTROL_CHARS, '')).trim()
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

// texto de várias linhas: no máximo uma linha em branco seguida
const cleanLines = (text: string): string =>
    text
        .replace(/\r\n?/g, '\n')
        .replace(CONTROL_CHARS_EXCEPT_NEWLINE, '')
        .replace(/\n{3,}/g, '\n\n')

// Aceita objetos literais e os de protótipo nulo (como o req.query do Express).
function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
    const proto: unknown = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
}

import type { CardDetails } from '../types'

export type CardErrors = Partial<Record<keyof CardDetails, string>>

export const onlyDigits = (value: string) => value.replace(/\D/g, '')

export const formatCardNumber = (value: string) =>
    onlyDigits(value)
        .slice(0, 19)
        .replace(/(\d{4})(?=\d)/g, '$1 ')

export const formatExpiry = (value: string) => {
    const digits = onlyDigits(value).slice(0, 4)
    return digits.length > 2
        ? `${digits.slice(0, 2)}/${digits.slice(2)}`
        : digits
}

export const getCardBrand = (number: string) => {
    const digits = onlyDigits(number)
    if (/^4/.test(digits)) return 'Visa'
    if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits))
        return 'Mastercard'
    if (/^3[47]/.test(digits)) return 'Amex'
    return 'Cartão'
}

export const maskCardNumber = (number: string) =>
    `•••• ${onlyDigits(number).slice(-4)}`

const passesLuhn = (digits: string) => {
    let sum = 0
    for (let i = 0; i < digits.length; i++) {
        let digit = Number(digits[digits.length - 1 - i])
        if (i % 2 === 1) {
            digit *= 2
            if (digit > 9) digit -= 9
        }
        sum += digit
    }
    return sum % 10 === 0
}

const isExpiryValid = (expiry: string) => {
    const match = /^(\d{2})\/(\d{2})$/.exec(expiry)
    if (!match) return false

    const month = Number(match[1])
    const year = 2000 + Number(match[2])
    if (month < 1 || month > 12) return false

    // o cartão vale até o último dia do mês de validade
    const now = new Date()
    return (
        year > now.getFullYear() ||
        (year === now.getFullYear() && month >= now.getMonth() + 1)
    )
}

export const validateCard = (card: CardDetails): CardErrors => {
    const errors: CardErrors = {}
    const digits = onlyDigits(card.number)
    const cvvLength = getCardBrand(digits) === 'Amex' ? 4 : 3

    if (digits.length < 13 || !passesLuhn(digits))
        errors.number = 'Número de cartão inválido'
    if (card.holder.trim().length < 3)
        errors.holder = 'Informe o nome impresso no cartão'
    if (!isExpiryValid(card.expiry)) errors.expiry = 'Validade inválida'
    if (card.cvv.length !== cvvLength)
        errors.cvv = `O CVV deve ter ${cvvLength} dígitos`

    return errors
}

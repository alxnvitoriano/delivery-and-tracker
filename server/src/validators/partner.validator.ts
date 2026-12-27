import { PartnerStatus } from '../enums/PartnerStatus.js'
import { needsLicense, VEHICLE_TYPES, type VehicleType } from '../enums/VehicleType.js'
import { readTermsAcceptance, type NewAccountInput } from './auth.validator.js'
import { InputReader, type StringRule } from './InputReader.js'
import { NAME_RULE, PHONE_RULE } from './rules.js'

// O que a loja confere antes de aprovar. Os documentos ficam sem pontuação.
export interface PartnerRegistrationInput {
    name: string
    phone: string
    vehicleType: VehicleType
    cpf: string
    // nulos em quem entrega de bicicleta
    cnh: string | null
    plate: string | null
}

// Cadastro público: os dados da conta e a loja para a qual ele quer entregar
export interface PartnerSignupInput extends PartnerRegistrationInput {
    account: Pick<NewAccountInput, 'email' | 'password'>
    storeSlug: string
}

export const PARTNER_DECISIONS = [PartnerStatus.APPROVED, PartnerStatus.REJECTED] as const
export type PartnerDecision = (typeof PARTNER_DECISIONS)[number]

export interface PartnerDecisionInput {
    status: PartnerDecision
    // só na recusa; "" na aprovação
    reason: string
}

const REGISTRATION_FIELDS = ['name', 'phone', 'vehicleType', 'cpf', 'cnh', 'plate'] as const

const CPF_RULE: StringRule = { max: 14, pattern: /^[\d.\s-]+$/, patternMessage: 'CPF inválido.' }
const CNH_RULE: StringRule = { max: 14, pattern: /^[\d.\s-]+$/, patternMessage: 'CNH inválida: são 11 números.' }
// placa antiga (ABC1234) ou Mercosul (ABC1D23), com ou sem hífen
const PLATE_RULE: StringRule = {
    max: 8,
    pattern: /^[a-z]{3}[\s-]?\d[a-z\d]\d{2}$/i,
    patternMessage: 'Placa inválida: use ABC1D23 ou ABC1234.',
}
const STORE_SLUG_RULE: StringRule = {
    max: 60,
    pattern: /^[a-z0-9]+(-[a-z0-9]+)*$/,
    patternMessage: 'Escolha uma loja da lista.',
}
const REASON_RULE: StringRule = { min: 3, max: 300, collapseSpaces: true }

export const validatePartnerSignup = (body: unknown): PartnerSignupInput => {
    const reader = new InputReader(body, [...REGISTRATION_FIELDS, 'email', 'password', 'storeSlug', 'acceptTerms'])
    const input: PartnerSignupInput = {
        ...readRegistration(reader),
        account: {
            email: reader.requiredEmail('email'),
            password: reader.requiredPassword('password', { enforcePolicy: true }),
        },
        storeSlug: reader.requiredString('storeSlug', STORE_SLUG_RULE),
    }
    readTermsAcceptance(reader)
    reader.finish()
    return input
}

// O próprio entregador corrige ou completa o cadastro: sempre todos os campos
export const validatePartnerRegistration = (body: unknown): PartnerRegistrationInput => {
    const reader = new InputReader(body, REGISTRATION_FIELDS)
    const input = readRegistration(reader)
    reader.finish()
    return input
}

export const validatePartnerDecision = (body: unknown): PartnerDecisionInput => {
    const reader = new InputReader(body, ['status', 'reason'])
    const status = reader.requiredOneOf('status', PARTNER_DECISIONS)
    let reason = ''
    if (status === PartnerStatus.APPROVED) {
        if (reader.optionalString('reason', { max: 300, allowEmpty: true })) {
            reader.invalid('reason', 'O motivo só vale para recusar.')
        }
    } else {
        reason = reader.requiredString('reason', REASON_RULE)
    }
    reader.finish()
    return { status, reason }
}

function readRegistration(reader: InputReader): PartnerRegistrationInput {
    const name = reader.requiredString('name', NAME_RULE)
    const phone = reader.requiredString('phone', PHONE_RULE)
    const vehicleType = reader.requiredOneOf('vehicleType', VEHICLE_TYPES)
    const cpf = onlyDigits(reader.requiredString('cpf', CPF_RULE))
    if (cpf && !isValidCpf(cpf)) reader.invalid('cpf', 'CPF inválido.')

    // bicicleta não pede habilitação nem placa: o que vier não é guardado
    if (!needsLicense(vehicleType)) return { name, phone, vehicleType, cpf, cnh: null, plate: null }

    const cnh = onlyDigits(reader.requiredString('cnh', CNH_RULE))
    if (cnh && cnh.length !== 11) reader.invalid('cnh', 'CNH inválida: são 11 números.')
    const plate = reader.requiredString('plate', PLATE_RULE).replace(/[\s-]/g, '').toUpperCase()
    return { name, phone, vehicleType, cpf, cnh, plate }
}

const onlyDigits = (text: string): string => text.replace(/\D/g, '')

// 11 números com os dois dígitos verificadores certos. Um número repetido
// (111.111.111-11) passa na conta, mas não é um CPF.
export const isValidCpf = (cpf: string): boolean => {
    if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false
    const digits = [...cpf].map(Number)
    const checkDigit = (length: number): number => {
        const sum = digits.slice(0, length).reduce((total, digit, index) => total + digit * (length + 1 - index), 0)
        return ((sum * 10) % 11) % 10
    }
    return checkDigit(9) === digits[9] && checkDigit(10) === digits[10]
}

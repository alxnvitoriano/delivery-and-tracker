import { Errors } from '../errors/AppError.js'
import type { StoreLocationData } from '../repositories/StoreRepository.js'
import { STORE_NOT_FOUND_MESSAGE } from '../utils/storeAccess.js'
import {
    CITY_RULE,
    readState,
    STATE_RULE,
    STREET_RULE,
    toZipDigits,
    ZIP_RULE,
} from './address.validator.js'
import { InputReader, type MoneyRange, type StringRule } from './InputReader.js'
import { STORE_CATEGORIES, type StoreCategory } from '../enums/StoreCategory.js'
import { StoreStatus } from '../enums/StoreStatus.js'
import { readTermsAcceptance, type NewAccountInput } from './auth.validator.js'
import { IMAGE_URL_RULE, LATITUDE_RANGE, LONGITUDE_RANGE, NAME_RULE, PHONE_RULE, UUID_PATTERN } from './rules.js'

const STORE_FIELDS = ['address', 'city', 'state', 'zip', 'lat', 'lng'] as const

const STORE_NAME_RULE: StringRule = { min: 2, max: 80, collapseSpaces: true }
const STORE_DESCRIPTION_RULE: StringRule = { max: 300, allowEmpty: true }
// telefone de contato da loja; "" apaga
const STORE_PHONE_RULE: StringRule = { ...PHONE_RULE, allowEmpty: true }
// logo da loja na vitrine: link de imagem, como a foto do produto; "" apaga
const STORE_LOGO_RULE: StringRule = { ...IMAGE_URL_RULE, allowEmpty: true }
// taxa de entrega: de grátis (0) a R$ 100
const DELIVERY_FEE_RANGE: MoneyRange = { minCents: 0, maxCents: 10_000 }
// entrega grátis acima de / pedido mínimo: até R$ 1.000
const FREE_DELIVERY_RANGE: MoneyRange = { minCents: 1, maxCents: 100_000 }
const MIN_ORDER_RANGE: MoneyRange = { minCents: 0, maxCents: 100_000 }

// Dados da loja que o painel edita. Valores em centavos; freeDeliveryAboveCents
// null: a entrega nunca é grátis.
export interface StoreSettingsInput {
    name?: string
    category?: StoreCategory
    description?: string
    phone?: string
    logo?: string
    deliveryFeeCents?: number
    freeDeliveryAboveCents?: number | null
    minOrderCents?: number
    // aberta agora: fechada não recebe pedidos
    isOpen?: boolean
}

// POST /api/stores (ADMIN): loja nova, ainda fechada e fora da vitrine
export interface NewStoreInput {
    name: string
    category: StoreCategory
    description: string
    phone: string
    deliveryFeeCents: number
    freeDeliveryAboveCents: number | null
    minOrderCents: number
}

export const validateCreateStore = (body: unknown): NewStoreInput => {
    const reader = new InputReader(body, [
        'name',
        'category',
        'description',
        'phone',
        'deliveryFee',
        'freeDeliveryAbove',
        'minOrder',
    ])
    const input: NewStoreInput = {
        name: reader.requiredString('name', STORE_NAME_RULE),
        category: reader.requiredOneOf('category', STORE_CATEGORIES),
        description: reader.optionalString('description', STORE_DESCRIPTION_RULE) ?? '',
        phone: reader.optionalString('phone', STORE_PHONE_RULE) ?? '',
        deliveryFeeCents: reader.requiredMoney('deliveryFee', DELIVERY_FEE_RANGE),
        freeDeliveryAboveCents: reader.nullableMoney('freeDeliveryAbove', FREE_DELIVERY_RANGE) ?? null,
        minOrderCents: reader.optionalMoney('minOrder', MIN_ORDER_RANGE) ?? 0,
    }
    reader.finish()
    return input
}

// PATCH /api/stores/:id: só o que veio muda. A situação (vitrine) e o link não
// mudam por aqui.
export const validateUpdateStore = (body: unknown): StoreSettingsInput => {
    const fields = [
        'name',
        'category',
        'description',
        'phone',
        'logo',
        'deliveryFee',
        'freeDeliveryAbove',
        'minOrder',
        'isOpen',
    ] as const
    const reader = new InputReader(body, fields)
    reader.requireAtLeastOne(fields)
    const input: StoreSettingsInput = {
        name: reader.optionalString('name', STORE_NAME_RULE),
        category: reader.optionalOneOf('category', STORE_CATEGORIES),
        description: reader.optionalString('description', STORE_DESCRIPTION_RULE),
        phone: reader.optionalString('phone', STORE_PHONE_RULE),
        logo: reader.optionalString('logo', STORE_LOGO_RULE),
        deliveryFeeCents: reader.optionalMoney('deliveryFee', DELIVERY_FEE_RANGE),
        freeDeliveryAboveCents: reader.nullableMoney('freeDeliveryAbove', FREE_DELIVERY_RANGE),
        minOrderCents: reader.optionalMoney('minOrder', MIN_ORDER_RANGE),
        isOpen: reader.optionalBoolean('isOpen'),
    }
    reader.finish()
    return input
}

// POST /api/auth/register-store: a própria loja se inscreve. Cria a loja
// (fechada, esperando a aprovação) e o login do dono, que é LOJISTA dela.
export interface StoreSignupInput {
    store: { name: string; category: StoreCategory; phone: string }
    // o telefone do dono é obrigatório: é por ele que a plataforma conversa
    owner: NewAccountInput & { phone: string }
}

export const validateStoreSignup = (body: unknown): StoreSignupInput => {
    const reader = new InputReader(body, [
        'storeName',
        'storeCategory',
        'storePhone',
        'name',
        'email',
        'password',
        'phone',
        'acceptTerms',
    ])
    const input: StoreSignupInput = {
        store: {
            name: reader.requiredString('storeName', STORE_NAME_RULE),
            category: reader.requiredOneOf('storeCategory', STORE_CATEGORIES),
            phone: reader.optionalString('storePhone', STORE_PHONE_RULE) ?? '',
        },
        owner: {
            name: reader.requiredString('name', NAME_RULE),
            email: reader.requiredEmail('email'),
            password: reader.requiredPassword('password', { enforcePolicy: true }),
            phone: reader.requiredString('phone', PHONE_RULE),
        },
    }
    readTermsAcceptance(reader)
    reader.finish()
    return input
}

// as decisões da plataforma: aprovar ou reativar (ACTIVE), recusar, suspender
export const STORE_DECISIONS = [StoreStatus.ACTIVE, StoreStatus.REJECTED, StoreStatus.SUSPENDED] as const
export type StoreDecisionStatus = (typeof STORE_DECISIONS)[number]

// mesmos limites dos motivos de cancelamento (o ReasonModal do painel)
const STORE_REASON_RULE: StringRule = { min: 3, max: 300, collapseSpaces: true }

// PATCH /api/stores/:id/status (ADMIN). Recusar e suspender pedem o motivo,
// que vai para o lojista; aprovar não leva motivo.
export interface StoreStatusInput {
    status: StoreDecisionStatus
    reason: string
}

export const validateStoreStatus = (body: unknown): StoreStatusInput => {
    const reader = new InputReader(body, ['status', 'reason'])
    const status = reader.requiredOneOf('status', STORE_DECISIONS)
    let reason = ''
    if (status === StoreStatus.ACTIVE) {
        if (reader.optionalString('reason', { max: 300, allowEmpty: true })) {
            reader.invalid('reason', 'O motivo só vale para recusar ou suspender.')
        }
    } else {
        reason = reader.requiredString('reason', STORE_REASON_RULE)
    }
    reader.finish()
    return { status, reason }
}

// Link da loja na vitrine: malformado responde 404, como um link inexistente
// (mesmo formato do CHECK Store_slug_format)
export const validateStoreSlug = (slug: unknown): string => {
    if (typeof slug !== 'string' || slug.length > 60 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
        throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
    }
    return slug
}

// Id malformado responde 404, como um id inexistente.
export const validateStoreId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
    return id
}

// PUT /api/store e /api/stores/:id/location: o endereço inteiro, com o ponto
// confirmado no mapa
export const validateStoreLocation = (body: unknown): StoreLocationData => {
    const reader = new InputReader(body, STORE_FIELDS)
    const input: StoreLocationData = {
        address: reader.requiredString('address', STREET_RULE),
        city: reader.requiredString('city', CITY_RULE),
        state: readState(reader.requiredString('state', STATE_RULE), reader) ?? '',
        zip: toZipDigits(reader.requiredString('zip', ZIP_RULE)) ?? '',
        lat: reader.requiredNumber('lat', LATITUDE_RANGE),
        lng: reader.requiredNumber('lng', LONGITUDE_RANGE),
    }
    reader.finish()
    return input
}

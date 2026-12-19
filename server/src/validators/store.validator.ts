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
import { LATITUDE_RANGE, LONGITUDE_RANGE, PHONE_RULE, UUID_PATTERN } from './rules.js'

const STORE_FIELDS = ['address', 'city', 'state', 'zip', 'lat', 'lng'] as const

const STORE_NAME_RULE: StringRule = { min: 2, max: 80, collapseSpaces: true }
const STORE_DESCRIPTION_RULE: StringRule = { max: 500, allowEmpty: true }
// telefone de contato da loja; "" apaga
const STORE_PHONE_RULE: StringRule = { ...PHONE_RULE, allowEmpty: true }
// taxa de entrega: de grátis (0) a R$ 100
const DELIVERY_FEE_RANGE: MoneyRange = { minCents: 0, maxCents: 10_000 }
// entrega grátis acima de / pedido mínimo: até R$ 1.000
const FREE_DELIVERY_RANGE: MoneyRange = { minCents: 1, maxCents: 100_000 }
const MIN_ORDER_RANGE: MoneyRange = { minCents: 0, maxCents: 100_000 }

// Dados da loja que o painel edita. Valores em centavos; freeDeliveryAboveCents
// null: a entrega nunca é grátis.
export interface StoreSettingsInput {
    name?: string
    description?: string
    phone?: string
    deliveryFeeCents?: number
    freeDeliveryAboveCents?: number | null
    minOrderCents?: number
    // aberta agora: fechada não recebe pedidos
    isOpen?: boolean
}

// POST /api/stores (ADMIN): loja nova, ainda fechada e fora da vitrine
export interface NewStoreInput {
    name: string
    description: string
    phone: string
    deliveryFeeCents: number
    freeDeliveryAboveCents: number | null
    minOrderCents: number
}

export const validateCreateStore = (body: unknown): NewStoreInput => {
    const reader = new InputReader(body, ['name', 'description', 'phone', 'deliveryFee', 'freeDeliveryAbove', 'minOrder'])
    const input: NewStoreInput = {
        name: reader.requiredString('name', STORE_NAME_RULE),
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
    const fields = ['name', 'description', 'phone', 'deliveryFee', 'freeDeliveryAbove', 'minOrder', 'isOpen'] as const
    const reader = new InputReader(body, fields)
    reader.requireAtLeastOne(fields)
    const input: StoreSettingsInput = {
        name: reader.optionalString('name', STORE_NAME_RULE),
        description: reader.optionalString('description', STORE_DESCRIPTION_RULE),
        phone: reader.optionalString('phone', STORE_PHONE_RULE),
        deliveryFeeCents: reader.optionalMoney('deliveryFee', DELIVERY_FEE_RANGE),
        freeDeliveryAboveCents: reader.nullableMoney('freeDeliveryAbove', FREE_DELIVERY_RANGE),
        minOrderCents: reader.optionalMoney('minOrder', MIN_ORDER_RANGE),
        isOpen: reader.optionalBoolean('isOpen'),
    }
    reader.finish()
    return input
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

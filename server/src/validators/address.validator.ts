import { isBrazilianState } from '../enums/BrazilianState.js'
import { Errors } from '../errors/AppError.js'
import type { AddressData, AddressUpdate } from '../repositories/AddressRepository.js'
import { InputReader, type StringRule } from './InputReader.js'
import { UUID_PATTERN } from './rules.js'

export const ADDRESS_NOT_FOUND_MESSAGE = 'Endereço não encontrado.'

const LABEL_RULE: StringRule = { min: 1, max: 40, collapseSpaces: true }
// rua, número, complemento e bairro numa linha só
const STREET_RULE: StringRule = { min: 5, max: 200, collapseSpaces: true }
const CITY_RULE: StringRule = { min: 2, max: 100, collapseSpaces: true }
const STATE_RULE: StringRule = { max: 2, pattern: /^[a-z]{2}$/i, patternMessage: 'Use a sigla do estado, como MG.' }
const ZIP_RULE: StringRule = {
    max: 9,
    pattern: /^\d{5}-?\d{3}$/,
    patternMessage: 'CEP inválido. Use 8 dígitos, como 39800-000.',
}
const LATITUDE_RANGE = { min: -90, max: 90 }
const LONGITUDE_RANGE = { min: -180, max: 180 }

const ADDRESS_FIELDS = ['label', 'address', 'city', 'state', 'zip', 'lat', 'lng', 'isDefault'] as const

export interface CreateAddressInput extends AddressData {
    isDefault: boolean
}

// isDefault: true torna este o padrão; false só vale para quem já não é
export type UpdateAddressInput = AddressUpdate & { isDefault?: boolean }

export const validateAddressId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound(ADDRESS_NOT_FOUND_MESSAGE)
    return id
}

// POST /api/addresses
export const validateCreateAddress = (body: unknown): CreateAddressInput => {
    const reader = new InputReader(body, ADDRESS_FIELDS)
    const { lat, lng } = readCoordinates(reader)
    const input: CreateAddressInput = {
        label: reader.requiredString('label', LABEL_RULE),
        address: reader.requiredString('address', STREET_RULE),
        city: reader.requiredString('city', CITY_RULE),
        state: readState(reader.requiredString('state', STATE_RULE), reader) ?? '',
        zip: toZipDigits(reader.requiredString('zip', ZIP_RULE)) ?? '',
        lat: lat ?? null,
        lng: lng ?? null,
        isDefault: reader.optionalBoolean('isDefault') ?? false,
    }
    reader.finish()
    return input
}

// PATCH /api/addresses/:id: só os campos enviados mudam
export const validateUpdateAddress = (body: unknown): UpdateAddressInput => {
    const reader = new InputReader(body, ADDRESS_FIELDS)
    reader.requireAtLeastOne(ADDRESS_FIELDS)
    const input: UpdateAddressInput = {
        label: reader.optionalString('label', LABEL_RULE),
        address: reader.optionalString('address', STREET_RULE),
        city: reader.optionalString('city', CITY_RULE),
        state: readState(reader.optionalString('state', STATE_RULE), reader),
        zip: toZipDigits(reader.optionalString('zip', ZIP_RULE)),
        ...readCoordinates(reader),
        isDefault: reader.optionalBoolean('isDefault'),
    }
    reader.finish()
    return input
}

// "mg" vira "MG"; sigla que não é de um estado é recusada
function readState(value: string | undefined, reader: InputReader): string | undefined {
    if (!value) return undefined
    const state = value.toUpperCase()
    if (!isBrazilianState(state)) {
        reader.invalid('state', 'Estado inválido.')
        return undefined
    }
    return state
}

// "39800-000" vira "39800000"
const toZipDigits = (value: string | undefined): string | undefined => value?.replace('-', '')

// latitude e longitude andam juntas: as duas ou nenhuma (null apaga as duas)
function readCoordinates(reader: InputReader): { lat?: number | null; lng?: number | null } {
    const lat = reader.nullableNumber('lat', LATITUDE_RANGE)
    const lng = reader.nullableNumber('lng', LONGITUDE_RANGE)
    if ((lat === undefined) !== (lng === undefined) || (lat === null) !== (lng === null)) {
        reader.invalid('lat', 'Informe latitude e longitude juntas.')
    }
    return { lat, lng }
}

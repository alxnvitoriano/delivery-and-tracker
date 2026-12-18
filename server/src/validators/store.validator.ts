import type { StoreLocationData } from '../repositories/StoreRepository.js'
import {
    CITY_RULE,
    readState,
    STATE_RULE,
    STREET_RULE,
    toZipDigits,
    ZIP_RULE,
} from './address.validator.js'
import { InputReader } from './InputReader.js'
import { LATITUDE_RANGE, LONGITUDE_RANGE } from './rules.js'

const STORE_FIELDS = ['address', 'city', 'state', 'zip', 'lat', 'lng'] as const

// PUT /api/store: o endereço inteiro, com o ponto confirmado no mapa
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

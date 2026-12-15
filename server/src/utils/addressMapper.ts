import type { Address } from '../generated/prisma/client.js'
import type { PublicAddress } from '../types/address.js'

export const toPublicAddress = (address: Address): PublicAddress => ({
    id: address.id,
    label: address.label,
    address: address.address,
    city: address.city,
    state: address.state,
    zip: address.zip,
    isDefault: address.isDefault,
    lat: address.lat,
    lng: address.lng,
    createdAt: address.createdAt,
    updatedAt: address.updatedAt,
})

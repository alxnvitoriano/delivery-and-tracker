import type { GeoPoint } from '../types'
import { distanceMeters } from './geolocation'

// Onde a plataforma entrega: por enquanto, só na cidade de Mucuri (a sede). A
// mesma regra da API, que é quem decide (server/src/utils/deliveryArea.ts).
export const DELIVERY_AREA = {
    city: 'Mucuri',
    state: 'BA',
    center: { lat: -18.0865, lng: -39.5513 },
    radiusMeters: 10_000,
} as const

export const OUTSIDE_DELIVERY_AREA_MESSAGE = `Por enquanto, entregamos só na cidade de ${DELIVERY_AREA.city}/${DELIVERY_AREA.state}.`

interface DeliveryPlace {
    city: string
    state: string
    lat: number | null
    lng: number | null
}

// sem acentos, maiúsculas nem espaços sobrando
const plain = (value: string) =>
    value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .trim()
        .toLowerCase()

const isInCity = ({ city, state }: DeliveryPlace) =>
    state === DELIVERY_AREA.state && plain(city) === plain(DELIVERY_AREA.city)

const isPointInArea = (point: GeoPoint) =>
    distanceMeters(DELIVERY_AREA.center, point) <= DELIVERY_AREA.radiusMeters

// o que está fora da área, por campo do formulário; vazio quando dá para entregar
export const deliveryAreaErrors = (
    place: DeliveryPlace
): { city?: string; lat?: string } => {
    if (!isInCity(place)) return { city: OUTSIDE_DELIVERY_AREA_MESSAGE }
    const { lat, lng } = place
    if (lat !== null && lng !== null && !isPointInArea({ lat, lng }))
        return {
            lat: `O ponto no mapa está fora da área de entrega. ${OUTSIDE_DELIVERY_AREA_MESSAGE}`,
        }
    return {}
}

export const isDeliverable = (place: DeliveryPlace) =>
    Object.keys(deliveryAreaErrors(place)).length === 0

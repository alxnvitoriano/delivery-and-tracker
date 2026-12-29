import type { ErrorDetails } from '../errors/AppError.js'
import type { GeoPoint } from '../services/GeoProvider.js'
import { normalizeSearchText } from './search.js'

// Onde a plataforma entrega. Por enquanto, só na cidade de Mucuri (a sede): o
// município também tem distritos longe, como Itabatã, que ficam fora do raio.
// Mudou aqui? Mude também no front (client/src/utils/deliveryArea.ts).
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

// O que está fora da área, por campo do endereço; null quando dá para entregar.
// O ponto no mapa também é conferido: é ele que guia o entregador, e o texto da
// cidade qualquer um escreve. Sem ponto (endereço antigo), vale só a cidade.
export function deliveryAreaProblem({ city, state, lat, lng }: DeliveryPlace): ErrorDetails | null {
    if (state !== DELIVERY_AREA.state || normalizeSearchText(city) !== normalizeSearchText(DELIVERY_AREA.city)) {
        return { city: OUTSIDE_DELIVERY_AREA_MESSAGE }
    }
    if (lat !== null && lng !== null && distanceMeters(DELIVERY_AREA.center, { lat, lng }) > DELIVERY_AREA.radiusMeters) {
        return { lat: `O ponto no mapa está fora da área de entrega. ${OUTSIDE_DELIVERY_AREA_MESSAGE}` }
    }
    return null
}

// distância em linha reta (fórmula de haversine)
function distanceMeters(a: GeoPoint, b: GeoPoint): number {
    const rad = (degrees: number) => (degrees * Math.PI) / 180
    const h =
        Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
    return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

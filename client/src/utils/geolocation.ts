import type { GeoPoint } from '../types'

// GPS do navegador. Só funciona em HTTPS (ou localhost) e depois que a pessoa
// permite o acesso à localização no navegador.
export const GEOLOCATION_SUPPORTED =
    typeof navigator !== 'undefined' && 'geolocation' in navigator

// 6 casas decimais: cerca de 10 cm, mais que a precisão de um celular
const round = (value: number) => Math.round(value * 1e6) / 1e6

export const toGeoPoint = ({ coords }: GeolocationPosition): GeoPoint => ({
    lat: round(coords.latitude),
    lng: round(coords.longitude),
})

export const geolocationErrorMessage = (error: GeolocationPositionError) => {
    if (error.code === error.PERMISSION_DENIED)
        return 'O navegador bloqueou a localização. Libere o acesso à localização deste site nas configurações do navegador.'
    if (error.code === error.TIMEOUT)
        return 'O GPS demorou para responder. Tente de novo em um lugar aberto.'
    return 'Não foi possível descobrir sua localização agora.'
}

// pede a posição uma vez (ex.: marcar um endereço)
export const getCurrentPosition = () =>
    new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 20_000,
            maximumAge: 60_000,
        })
    )

// Sem GPS (computador), o navegador estima a posição pela rede e pode errar por
// quilômetros: acima disso, a posição não serve para marcar a porta
export const MAX_ADDRESS_ACCURACY_METERS = 150

// distância em linha reta, em metros (fórmula de haversine)
export const distanceMeters = (a: GeoPoint, b: GeoPoint) => {
    const rad = (deg: number) => (deg * Math.PI) / 180
    const dLat = rad(b.lat - a.lat)
    const dLng = rad(b.lng - a.lng)
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
    return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

export const formatDistance = (meters: number) =>
    meters < 1000
        ? `${Math.max(10, Math.round(meters / 10) * 10)} m`
        : `${(meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`

export const formatDuration = (seconds: number) => {
    const minutes = Math.max(1, Math.round(seconds / 60))
    if (minutes < 60) return `${minutes} min`
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest ? `${hours} h ${rest} min` : `${hours} h`
}

// Abre a navegação no app do entregador. Com o ponto marcado vai direto à
// porta; sem ele (endereço antigo), busca pelo texto do endereço.
export const navigationLinks = (
    destination: GeoPoint | null,
    addressText: string
) => {
    if (destination) {
        const point = `${destination.lat},${destination.lng}`
        return {
            google: `https://www.google.com/maps/dir/?api=1&destination=${point}&travelmode=driving`,
            waze: `https://waze.com/ul?ll=${point}&navigate=yes`,
        }
    }
    const query = encodeURIComponent(addressText)
    return {
        google: `https://www.google.com/maps/dir/?api=1&destination=${query}&travelmode=driving`,
        waze: `https://waze.com/ul?q=${query}&navigate=yes`,
    }
}

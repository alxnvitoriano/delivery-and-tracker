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

import type { GeoConfig } from '../config/env.js'
import { stateFromName } from '../enums/BrazilianState.js'

export interface GeoPoint {
    lat: number
    lng: number
}

// O que o CEP diz. Em cidades com CEP único (ex.: Mucuri, 45930-000) só vêm a
// cidade e o estado: rua e bairro ficam vazios e são buscados à parte.
export interface CepInfo {
    zip: string
    street: string
    district: string
    city: string
    state: string
}

// Uma sugestão da busca de endereço, já no formato do formulário
export interface PlaceSuggestion {
    label: string
    street: string
    number: string
    district: string
    city: string
    state: string
    zip: string
    lat: number
    lng: number
}

export interface DrivingRoute {
    distanceMeters: number
    durationSeconds: number
    // pontos [lat, lng] na ordem do caminho
    path: [number, number][]
}

// Fala com os serviços de mapas. Devolve null quando o serviço respondeu que não
// achou; lança GeoProviderError quando não respondeu ou respondeu com erro.
export interface GeoProvider {
    lookupCep(zip: string): Promise<CepInfo | null>
    search(query: string, near: GeoPoint | null): Promise<PlaceSuggestion[]>
    route(from: GeoPoint, to: GeoPoint): Promise<DrivingRoute | null>
}

export class GeoProviderError extends Error {}

const SEARCH_LIMIT = 8
// raio da busca em volta da loja (~45 km): o suficiente para a cidade e os distritos,
// e tira do caminho as ruas de mesmo nome em outras cidades
const SEARCH_RADIUS_DEGREES = 0.4
// linhas muito longas pesam no mapa do celular; acima disso, pula pontos
const MAX_PATH_POINTS = 400

interface ViaCepResponse {
    erro?: boolean | string
    cep?: string
    logradouro?: string
    bairro?: string
    localidade?: string
    uf?: string
}

interface PhotonFeature {
    geometry?: { coordinates?: [number, number] }
    properties?: {
        countrycode?: string
        type?: string
        name?: string
        street?: string
        housenumber?: string
        district?: string
        locality?: string
        city?: string
        county?: string
        state?: string
        postcode?: string
    }
}

interface OsrmResponse {
    code?: string
    routes?: { distance: number; duration: number; geometry?: { coordinates?: [number, number][] } }[]
}

// ViaCEP + Photon (OpenStreetMap) + OSRM: públicos e sem chave
export class HttpGeoProvider implements GeoProvider {
    constructor(private readonly config: GeoConfig) {}

    async lookupCep(zip: string): Promise<CepInfo | null> {
        const data = await this.getJson<ViaCepResponse>(`${this.config.cepUrl}/ws/${zip}/json/`, [400])
        if (!data || data.erro || !data.localidade || !data.uf) return null
        return {
            zip,
            street: data.logradouro?.trim() ?? '',
            district: data.bairro?.trim() ?? '',
            city: data.localidade.trim(),
            state: data.uf.trim().toUpperCase(),
        }
    }

    async search(query: string, near: GeoPoint | null): Promise<PlaceSuggestion[]> {
        const params = new URLSearchParams({ q: query, limit: String(SEARCH_LIMIT * 2), lang: 'default' })
        if (near) {
            params.set('lat', String(near.lat))
            params.set('lon', String(near.lng))
            const r = SEARCH_RADIUS_DEGREES
            params.set('bbox', [near.lng - r, near.lat - r, near.lng + r, near.lat + r].join(','))
        }
        const data = await this.getJson<{ features?: PhotonFeature[] }>(`${this.config.searchUrl}/api/?${params}`)
        const suggestions: PlaceSuggestion[] = []
        const seen = new Set<string>()
        for (const feature of data?.features ?? []) {
            const suggestion = toSuggestion(feature)
            if (!suggestion) continue
            // a mesma rua aparece em vários trechos: fica o primeiro
            const key = `${suggestion.street}|${suggestion.number}|${suggestion.district}|${suggestion.city}`.toLowerCase()
            if (seen.has(key)) continue
            seen.add(key)
            suggestions.push(suggestion)
            if (suggestions.length === SEARCH_LIMIT) break
        }
        return suggestions
    }

    async route(from: GeoPoint, to: GeoPoint): Promise<DrivingRoute | null> {
        const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`
        const url = `${this.config.routeUrl}/route/v1/driving/${coords}?overview=full&geometries=geojson`
        // 400 com code NoRoute/NoSegment: não há caminho por ruas entre os pontos
        const data = await this.getJson<OsrmResponse>(url, [400])
        const route = data?.code === 'Ok' ? data.routes?.[0] : undefined
        const coordinates = route?.geometry?.coordinates
        if (!route || !coordinates || coordinates.length < 2) return null
        return {
            distanceMeters: Math.round(route.distance),
            durationSeconds: Math.round(route.duration),
            path: thin(coordinates.map(([lng, lat]) => [round(lat), round(lng)])),
        }
    }

    // okStatuses: status de erro que ainda trazem uma resposta útil (ex.: "não achei")
    private async getJson<T>(url: string, okStatuses: number[] = []): Promise<T | null> {
        let res: Response
        try {
            res = await fetch(url, {
                headers: { 'User-Agent': this.config.userAgent, Accept: 'application/json' },
                signal: AbortSignal.timeout(this.config.timeoutMs),
            })
        } catch (error) {
            throw new GeoProviderError(`Serviço de mapas não respondeu: ${(error as Error).message}`)
        }
        if (!res.ok && !okStatuses.includes(res.status)) {
            throw new GeoProviderError(`Serviço de mapas respondeu ${res.status}`)
        }
        try {
            return (await res.json()) as T
        } catch {
            if (res.ok) throw new GeoProviderError('Resposta do serviço de mapas não é JSON')
            return null
        }
    }
}

function toSuggestion(feature: PhotonFeature): PlaceSuggestion | null {
    const props = feature.properties
    const coordinates = feature.geometry?.coordinates
    if (!props || !coordinates || props.countrycode?.toUpperCase() !== 'BR') return null
    // casa com número: a rua vem em "street"; rua: o nome dela vem em "name"
    const street = props.type === 'house' ? props.street : props.type === 'street' ? props.name : undefined
    const city = props.city ?? props.county
    const state = stateFromName(props.state)
    if (!street || !city || !state) return null

    const number = props.type === 'house' ? (props.housenumber ?? '') : ''
    // o OSM guarda o bairro em "district" ou "locality", conforme a cidade
    const district = props.district ?? (props.locality !== city ? props.locality : undefined) ?? ''
    const zip = (props.postcode ?? '').replace(/\D/g, '')
    const [lng, lat] = coordinates
    const label = [number ? `${street}, ${number}` : street, district, `${city} - ${state}`].filter(Boolean).join(', ')
    return {
        label,
        street,
        number,
        district,
        city,
        state,
        zip: zip.length === 8 ? zip : '',
        lat: round(lat),
        lng: round(lng),
    }
}

// 6 casas decimais: cerca de 10 cm
const round = (value: number) => Math.round(value * 1e6) / 1e6

// mantém o primeiro e o último ponto e espaça os do meio
function thin(path: [number, number][]): [number, number][] {
    if (path.length <= MAX_PATH_POINTS) return path
    const step = (path.length - 1) / (MAX_PATH_POINTS - 1)
    return Array.from({ length: MAX_PATH_POINTS }, (_, i) => path[Math.round(i * step)]!)
}

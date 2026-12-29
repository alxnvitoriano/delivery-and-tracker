import { Errors } from '../errors/AppError.js'
import { locationOf, type StoreRepository } from '../repositories/StoreRepository.js'
import type { Clock } from '../utils/clock.js'
import { DELIVERY_AREA } from '../utils/deliveryArea.js'
import {
    GeoProviderError,
    type CepInfo,
    type DrivingRoute,
    type GeoPoint,
    type GeoProvider,
    type PlaceSuggestion,
} from './GeoProvider.js'

const MINUTE_MS = 60_000
const CEP_TTL_MS = 7 * 24 * 60 * MINUTE_MS
const SEARCH_TTL_MS = 24 * 60 * MINUTE_MS
// a rota da loja até a casa não muda; a do entregador muda a cada posição nova
const ROUTE_TTL_MS = 30 * MINUTE_MS
const MAX_CACHE_ENTRIES = 500

// Guarda respostas por um tempo: os serviços públicos de mapa pedem uso moderado,
// e a mesma rota é pedida a cada atualização da tela do pedido.
class TtlCache<T> {
    private readonly entries = new Map<string, { value: T; expiresAt: number }>()

    constructor(
        private readonly ttlMs: number,
        private readonly clock: Clock
    ) {}

    get(key: string): T | undefined {
        const entry = this.entries.get(key)
        if (!entry) return undefined
        if (entry.expiresAt <= this.clock().getTime()) {
            this.entries.delete(key)
            return undefined
        }
        return entry.value
    }

    set(key: string, value: T): void {
        // a mais antiga sai primeiro (o Map guarda a ordem de inserção)
        if (this.entries.size >= MAX_CACHE_ENTRIES) this.entries.delete(this.entries.keys().next().value!)
        this.entries.set(key, { value, expiresAt: this.clock().getTime() + this.ttlMs })
    }
}

// 4 casas decimais (~11 m): o entregador parado no sinal não gera rota nova
const pointKey = ({ lat, lng }: GeoPoint) => `${lat.toFixed(4)},${lng.toFixed(4)}`

// CEP, busca de endereço (puxada para perto da loja) e rotas
export class GeoService {
    private readonly ceps: TtlCache<CepInfo | null>
    private readonly searches: TtlCache<PlaceSuggestion[]>
    private readonly routes: TtlCache<DrivingRoute | null>

    constructor(
        private readonly deps: { provider: GeoProvider; store: StoreRepository; clock: Clock }
    ) {
        this.ceps = new TtlCache(CEP_TTL_MS, deps.clock)
        this.searches = new TtlCache(SEARCH_TTL_MS, deps.clock)
        this.routes = new TtlCache(ROUTE_TTL_MS, deps.clock)
    }

    async lookupCep(zip: string): Promise<CepInfo> {
        let info = this.ceps.get(zip)
        if (info === undefined) {
            info = await this.call(() => this.deps.provider.lookupCep(zip), 'Não foi possível consultar o CEP agora.')
            this.ceps.set(zip, info)
        }
        if (!info) throw Errors.notFound('CEP não encontrado. Confira os números ou busque pelo nome da rua.')
        return info
    }

    async search(query: string): Promise<PlaceSuggestion[]> {
        // as sugestões começam por perto da loja principal; sem ela, pelo centro da cidade
        const store = await this.deps.store.findPrimary()
        const location = store && locationOf(store)
        const near = location ? { lat: location.lat, lng: location.lng } : { ...DELIVERY_AREA.center }
        const key = `${pointKey(near)}|${query.toLowerCase()}`
        const cached = this.searches.get(key)
        if (cached) return cached
        const found = await this.call(
            () => this.deps.provider.search(query, near),
            'Não foi possível buscar o endereço agora. Tente de novo ou marque o ponto direto no mapa.'
        )
        this.searches.set(key, found)
        return found
    }

    // null: não há caminho por ruas entre os pontos
    async route(from: GeoPoint, to: GeoPoint): Promise<DrivingRoute | null> {
        const key = `${pointKey(from)}>${pointKey(to)}`
        const cached = this.routes.get(key)
        if (cached !== undefined) return cached
        const route = await this.call(() => this.deps.provider.route(from, to), 'Não foi possível calcular a rota agora.')
        this.routes.set(key, route)
        return route
    }

    private async call<T>(run: () => Promise<T>, message: string): Promise<T> {
        try {
            return await run()
        } catch (error) {
            if (!(error instanceof GeoProviderError)) throw error
            console.error(error.message)
            throw Errors.geoUnavailable(message)
        }
    }
}

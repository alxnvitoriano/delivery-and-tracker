import type {
    CepInfo,
    OrderRoute,
    PlaceSuggestion,
    StoreLocation,
} from '../types'
import { request } from './api'

// Mapas pela API (ela fala com ViaCEP, OpenStreetMap e OSRM e guarda as
// respostas): busca de CEP e de rua, endereço da loja e rota do pedido.

// CEP só com os dígitos; 404 quando não existe
export const lookupCep = async (zip: string, signal?: AbortSignal) => {
    const data = await request<{ address: CepInfo }>(
        `/geo/cep/${encodeURIComponent(zip)}`,
        { signal }
    )
    return data.address
}

// ruas e casas perto da loja (a API centra a busca nela)
export const searchPlaces = async (query: string, signal?: AbortSignal) => {
    const data = await request<{ suggestions: PlaceSuggestion[] }>(
        '/geo/search',
        { query: { q: query }, signal }
    )
    return data.suggestions
}

// null enquanto a loja não cadastrou o endereço
export const getStoreLocation = async (signal?: AbortSignal) => {
    const data = await request<{ store: StoreLocation | null }>('/store', {
        signal,
        optionalAuth: true,
    })
    return data.store
}

// só ADMIN
export const saveStoreLocation = async (input: StoreLocation) => {
    const data = await request<{ store: StoreLocation }>('/store', {
        method: 'PUT',
        body: input,
    })
    return data.store
}

// null quando não há rota a mostrar (pedido encerrado, endereço sem ponto, loja
// sem endereço ou nenhum caminho por ruas)
export const getOrderRoute = async (orderId: string, signal?: AbortSignal) => {
    const data = await request<{ route: OrderRoute | null }>(
        `/orders/${encodeURIComponent(orderId)}/route`,
        { signal }
    )
    return data.route
}

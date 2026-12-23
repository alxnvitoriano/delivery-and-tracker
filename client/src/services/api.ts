import type { AuthSession, User } from '../types'

// Cliente HTTP da API do MucuriFood.
// - Em dev o Vite encaminha /api para o Express (vite.config.ts). Em outro
//   ambiente, VITE_API_URL aponta para a API.
// - O access token fica só em memória. O refresh token está num cookie httpOnly
//   que o JavaScript não lê: o navegador o envia sozinho para /api/auth.
// - Um 401 numa rota autenticada renova a sessão uma vez e repete a chamada.

const API_URL = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/+$/, '')

// Marca de que este navegador fez login. Sem ela, quem nunca entrou não chama
// /auth/refresh a cada visita (a rota tem limite de requisições por IP).
const SESSION_HINT_KEY = 'mucurifood:has-session'

type ErrorDetails = Record<string, string>

type ApiPayload<T> =
    | { success: true; data: T }
    | { success: false; error: { code: string; message: string; details?: ErrorDetails } }

export class ApiError extends Error {
    readonly status: number
    readonly code: string
    readonly details?: ErrorDetails

    constructor(status: number, code: string, message: string, details?: ErrorDetails) {
        super(message)
        this.name = 'ApiError'
        this.status = status
        this.code = code
        this.details = details
    }
}

const connectionError = (status = 0) =>
    new ApiError(status, 'NETWORK_ERROR', 'Não foi possível conectar ao servidor. Tente novamente.')

// Mensagem para mostrar ao usuário. Num erro de validação, a do primeiro campo
// recusado diz mais que o "Dados inválidos." geral.
export const errorMessage = (error: unknown, fallback = 'Algo deu errado. Tente novamente.') => {
    if (!(error instanceof ApiError)) return fallback
    const [firstDetail] = Object.values(error.details ?? {})
    return firstDetail ?? error.message
}

type Query = Record<string, string | number | boolean | undefined>

export interface RequestOptions {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    // um Blob (foto) vai como está; o resto vai em JSON
    body?: unknown
    query?: Query
    // rotas que não usam o access token (login, cadastro...): um 401 ali não renova a sessão
    skipRefresh?: boolean
    // rotas públicas que aceitam o token (a loja): se a sessão não puder ser
    // renovada, repete a chamada como visitante em vez de falhar
    optionalAuth?: boolean
    signal?: AbortSignal
}

let accessToken: string | null = null
let refreshing: Promise<AuthSession | null> | null = null
let sessionListener: ((user: User | null) => void) | null = null

// O AuthContext ouve aqui as renovações feitas por baixo dos panos
export const setSessionListener = (listener: ((user: User | null) => void) | null) => {
    sessionListener = listener
}

export const startSession = (session: AuthSession) => {
    accessToken = session.accessToken
    localStorage.setItem(SESSION_HINT_KEY, '1')
}

export const endSession = () => {
    accessToken = null
    localStorage.removeItem(SESSION_HINT_KEY)
}

export const hasSessionHint = () => localStorage.getItem(SESSION_HINT_KEY) !== null

const toQueryString = (query?: Query) => {
    if (!query) return ''
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) params.set(key, String(value))
    }
    const text = params.toString()
    return text ? `?${text}` : ''
}

const encodeBody = (body: unknown): { type: string; content: BodyInit } =>
    body instanceof Blob
        ? { type: body.type, content: body }
        : { type: 'application/json', content: JSON.stringify(body) }

const send = async <T>(path: string, options: RequestOptions, token: string | null): Promise<T> => {
    const headers: Record<string, string> = { Accept: 'application/json' }
    const body = options.body === undefined ? undefined : encodeBody(options.body)
    if (body) headers['Content-Type'] = body.type
    if (token) headers.Authorization = `Bearer ${token}`

    let response: Response
    try {
        response = await fetch(`${API_URL}${path}${toQueryString(options.query)}`, {
            method: options.method ?? 'GET',
            headers,
            body: body?.content,
            credentials: 'include',
            signal: options.signal,
        })
    } catch (error) {
        if (options.signal?.aborted) throw error
        throw connectionError()
    }

    // resposta fora do formato da API: o proxy do Vite sem o server no ar, por exemplo
    const payload: ApiPayload<T> | null = await response.json().catch(() => null)
    if (payload?.success === true) return payload.data
    if (payload?.success === false) {
        const { code, message, details } = payload.error
        throw new ApiError(response.status, code, message, details)
    }
    throw connectionError(response.status)
}

// O server troca o refresh token a cada uso e, se o mesmo token chegar duas
// vezes, encerra a sessão inteira por suspeita de roubo. Por isso há uma só
// renovação por vez: as chamadas desta aba esperam a mesma promessa, e o lock
// do navegador põe as outras abas na fila (elas já enviam o cookie novo).
const withRefreshLock = async <T>(task: () => Promise<T>): Promise<T> => {
    if (!('locks' in navigator)) return task()
    return navigator.locks.request('mucurifood:refresh', () => task())
}

const renew = async (): Promise<AuthSession | null> => {
    try {
        const session = await send<AuthSession>('/auth/refresh', { method: 'POST' }, null)
        startSession(session)
        sessionListener?.(session.user)
        return session
    } catch (error) {
        // 401/403: sessão expirada, revogada ou conta desativada. Outros erros
        // (server fora do ar, limite de requisições) não encerram a sessão.
        if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 403)) {
            throw error
        }
        endSession()
        sessionListener?.(null)
        return null
    }
}

export const refreshSession = (): Promise<AuthSession | null> => {
    refreshing ??= withRefreshLock(renew).finally(() => {
        refreshing = null
    })
    return refreshing
}

export const request = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
    const token = accessToken
    try {
        return await send<T>(path, options, token)
    } catch (error) {
        if (options.skipRefresh || !(error instanceof ApiError) || error.status !== 401) throw error
        // outra chamada pode já ter renovado a sessão enquanto esta estava no ar
        const fresh = token !== accessToken ? accessToken : (await refreshSession())?.accessToken
        if (fresh) return send<T>(path, options, fresh)
        // sessão encerrada: a rota pública ainda atende como visitante
        if (options.optionalAuth && token) return send<T>(path, options, null)
        throw error
    }
}

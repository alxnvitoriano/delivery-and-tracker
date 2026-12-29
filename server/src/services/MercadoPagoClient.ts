import { GatewayError } from '../types/payment.js'

// o webhook do Mercado Pago espera resposta em até 22 s; sobra folga para o banco
const REQUEST_TIMEOUT_MS = 15_000

export type Json = Record<string, unknown>

export interface MercadoPagoRequest {
    body?: unknown
    // token da loja; ausente no OAuth, que se identifica pelo client_secret
    accessToken?: string
    idempotencyKey?: string
}

// Chamadas à API do Mercado Pago, sem o SDK: fetch direto. Qualquer resposta que
// não seja 2xx com um objeto vira GatewayError, com o código do Mercado Pago.
export class MercadoPagoClient {
    constructor(private readonly apiUrl: string) {}

    async send(
        method: 'GET' | 'POST' | 'PUT',
        path: string,
        { body, accessToken, idempotencyKey }: MercadoPagoRequest = {}
    ): Promise<Json> {
        const headers: Record<string, string> = { Accept: 'application/json' }
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`
        if (body !== undefined) headers['Content-Type'] = 'application/json'
        if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey

        let res: Response
        let raw: string
        try {
            res = await fetch(`${this.apiUrl}${path}`, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            })
            raw = await res.text()
        } catch (error) {
            throw new GatewayError(`Mercado Pago sem resposta: ${(error as Error).message}`, 0, 'network_error')
        }

        let json: unknown = null
        try {
            json = raw ? JSON.parse(raw) : null
        } catch {
            // corpo que não é JSON: tratado como erro abaixo
        }
        if (res.ok && isObject(json)) return json
        throw new GatewayError(
            `Mercado Pago respondeu ${res.status} em ${method} ${path}`,
            // 2xx sem um objeto não diz o que aconteceu: vale como falha deles
            res.ok ? 502 : res.status,
            errorCode(json) ?? `http_${res.status}`
        )
    }
}

export const isObject = (value: unknown): value is Json =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

// ids e códigos vêm ora como número, ora como texto
export const text = (value: unknown): string =>
    typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''

// { message, error, status, cause: [{ code, description }] }: a causa é o mais específico
function errorCode(json: unknown): string | undefined {
    if (!isObject(json)) return undefined
    const cause = Array.isArray(json.cause) ? json.cause[0] : undefined
    if (isObject(cause) && text(cause.code)) return text(cause.code)
    return text(json.code) || text(json.error) || undefined
}

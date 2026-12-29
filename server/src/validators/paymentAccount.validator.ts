import { InputReader } from './InputReader.js'

export interface ConnectCallbackInput {
    code: string
    state: string
}

// POST /api/stores/payment-account/callback: o que o Mercado Pago devolve na URL
export const validateConnectCallback = (body: unknown): ConnectCallbackInput => {
    const reader = new InputReader(body, ['code', 'state'])
    const input = {
        code: reader.requiredString('code', { max: 200 }),
        state: reader.requiredString('state', { max: 600 }),
    }
    reader.finish()
    return input
}

import { createHmac, timingSafeEqual } from 'node:crypto'

export interface WebhookSignatureInput {
    // cabeçalho x-signature: "ts=1704908010,v1=618c..."
    signature: string | undefined
    // cabeçalho x-request-id
    requestId: string | undefined
    // data.id da query string, como veio (sem mudar maiúsculas)
    dataId: string | undefined
    secret: string
    nowMs: number
    // diferença máxima entre o ts do aviso e o relógio do servidor
    toleranceSeconds?: number
}

// Confere a assinatura de um webhook do Mercado Pago, como o SDK oficial
// (src/utils/webhook do sdk-nodejs): HMAC-SHA256 em hex de
// "id:{data.id};request-id:{x-request-id};ts:{ts};", omitindo id e request-id
// quando não vêm. O corpo da requisição não entra na assinatura.
export function isValidWebhookSignature({
    signature,
    requestId,
    dataId,
    secret,
    nowMs,
    toleranceSeconds = 300,
}: WebhookSignatureInput): boolean {
    if (!signature) return false

    let ts: string | undefined
    let v1: string | undefined
    for (const part of signature.split(',')) {
        const separator = part.indexOf('=')
        if (separator <= 0) continue
        const key = part.slice(0, separator).trim().toLowerCase()
        const value = part.slice(separator + 1).trim()
        if (key === 'ts') ts = value
        else if (key === 'v1') v1 = value
    }
    if (!ts || !/^\d+$/.test(ts) || !v1) return false

    const id = dataId?.trim()
    const request = requestId?.trim()
    const parts = [...(id ? [`id:${id}`] : []), ...(request ? [`request-id:${request}`] : []), `ts:${ts}`]
    const manifest = `${parts.join(';')};`

    const expected = Buffer.from(createHmac('sha256', secret).update(manifest).digest('hex'))
    const received = Buffer.from(v1)
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return false

    // ts em segundos; um aviso antigo reenviado por terceiros é recusado
    return Math.abs(nowMs - Number(ts) * 1000) / 1000 <= toleranceSeconds
}

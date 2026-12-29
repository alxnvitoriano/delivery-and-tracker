import { createHmac, timingSafeEqual } from 'node:crypto'

export interface WebhookSignatureInput {
    // cabeçalho x-signature: "ts=1704908010,v1=618c..."
    signature: string | undefined
    // cabeçalho x-request-id
    requestId: string | undefined
    // data.id da query string, como veio
    dataId: string | undefined
    secret: string
    nowMs: number
}

// O Mercado Pago reenvia por horas ou dias um aviso que não foi respondido, e
// não documenta se assina de novo a cada envio. A janela é larga porque recusar
// um reenvio perde um pagamento, e repetir um aviso antigo não muda nada: o
// estado do pedido vem sempre da consulta à API.
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

// Confere a assinatura de um webhook do Mercado Pago: HMAC-SHA256 em hex de
// "id:{data.id};request-id:{x-request-id};ts:{ts};", omitindo id e request-id
// quando não vêm. O corpo da requisição não entra na assinatura.
// As fontes oficiais divergem em dois pontos, e os dois formatos valem: a
// documentação usa o id em minúsculas e o ts em milissegundos; o SDK
// (src/utils/webhook do sdk-nodejs), o id como veio e o ts em segundos.
export function isValidWebhookSignature({
    signature,
    requestId,
    dataId,
    secret,
    nowMs,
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
    const received = Buffer.from(v1)
    const matches = [id, id?.toLowerCase()].some((signedId) => {
        const parts = [...(signedId ? [`id:${signedId}`] : []), ...(request ? [`request-id:${request}`] : []), `ts:${ts}`]
        const expected = Buffer.from(createHmac('sha256', secret).update(`${parts.join(';')};`).digest('hex'))
        return expected.length === received.length && timingSafeEqual(expected, received)
    })
    if (!matches) return false

    // em segundos o ts tem 10 dígitos; em milissegundos, 13
    const sentAtMs = ts.length > 11 ? Number(ts) : Number(ts) * 1000
    return Math.abs(nowMs - sentAtMs) <= MAX_AGE_MS
}

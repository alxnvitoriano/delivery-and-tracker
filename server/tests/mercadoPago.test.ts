import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { MercadoPagoGateway } from '../src/services/MercadoPagoGateway.js'
import { GatewayError, outcomeOf } from '../src/types/payment.js'
import { isValidWebhookSignature } from '../src/utils/webhookSignature.js'

interface Received {
    method: string
    url: string
    headers: IncomingHttpHeaders
    body: unknown
}

// API do Mercado Pago de mentira: grava a requisição e devolve a resposta combinada
describe('MercadoPagoGateway (formato das requisições da Orders API)', () => {
    let server: Server
    let gateway: MercadoPagoGateway
    let received: Received[]
    let reply: { status: number; body: unknown }

    before(async () => {
        server = createServer((req, res) => {
            let raw = ''
            req.on('data', (chunk: Buffer) => (raw += chunk.toString()))
            req.on('end', () => {
                received.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body: raw ? JSON.parse(raw) : null })
                res.writeHead(reply.status, { 'content-type': 'application/json' })
                res.end(JSON.stringify(reply.body))
            })
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        const { port } = server.address() as AddressInfo
        gateway = new MercadoPagoGateway({ accessToken: 'TEST-token', apiUrl: `http://127.0.0.1:${port}` })
    })

    after(() => server.close())

    beforeEach(() => {
        received = []
        reply = { status: 201, body: PIX_ORDER }
    })

    it('Pix: corpo, cabeçalhos e leitura do QR Code', async () => {
        const order = await gateway.createOrder({
            idempotencyKey: 'pedido-1-create',
            externalReference: 'pedido-1',
            amountCents: 1879,
            payer: { email: 'ana@exemplo.com', firstName: 'Ana' },
            method: { kind: 'pix', expiresInMinutes: 30 },
        })

        const [request] = received
        assert.equal(request?.method, 'POST')
        assert.equal(request?.url, '/v1/orders')
        assert.equal(request?.headers.authorization, 'Bearer TEST-token')
        assert.equal(request?.headers['x-idempotency-key'], 'pedido-1-create')
        assert.deepEqual(request?.body, {
            type: 'online',
            processing_mode: 'automatic',
            external_reference: 'pedido-1',
            total_amount: '18.79',
            payer: { email: 'ana@exemplo.com', first_name: 'Ana' },
            transactions: {
                payments: [{ amount: '18.79', payment_method: { id: 'pix', type: 'bank_transfer' }, expiration_time: 'PT30M' }],
            },
        })
        assert.deepEqual(order, {
            id: 'ORD01TESTE',
            status: 'action_required',
            statusDetail: 'waiting_transfer',
            externalReference: 'pedido-1',
            paymentId: 'PAY01TESTE',
            pix: { qrCode: '00020126copiaecola', qrCodeBase64: 'iVBORw0KGgo=', ticketUrl: 'https://mp.test/ticket' },
        })
        assert.equal(outcomeOf(order), 'pending')
    })

    it('cartão: token, bandeira e parcelas; recusa que volta como erro HTTP com a order', async () => {
        reply = { status: 402, body: { ...CARD_ORDER, status: 'failed', status_detail: 'card_insufficient_amount' } }
        const order = await gateway.createOrder({
            idempotencyKey: 'pedido-2-create',
            externalReference: 'pedido-2',
            amountCents: 5000,
            payer: { email: 'ana@exemplo.com', identification: { type: 'CPF', number: '12345678909' } },
            method: { kind: 'card', token: 'tok123', paymentMethodId: 'master', installments: 1 },
        })
        const body = received[0]?.body as { payer: unknown; transactions: { payments: unknown[] } }
        assert.deepEqual(body.payer, { email: 'ana@exemplo.com', identification: { type: 'CPF', number: '12345678909' } })
        assert.deepEqual(body.transactions.payments[0], {
            amount: '50.00',
            payment_method: { id: 'master', type: 'credit_card', token: 'tok123', installments: 1 },
        })
        assert.equal(outcomeOf(order), 'failed')
        assert.equal(order.statusDetail, 'card_insufficient_amount')
        assert.equal(order.pix, null)
    })

    it('recusa real do sandbox: 402 com a order em data e o motivo no pagamento', async () => {
        reply = {
            status: 402,
            body: {
                errors: [{ code: 'failed', message: 'The following transactions failed', details: ['PAY02: rejected_by_issuer'] }],
                data: {
                    ...CARD_ORDER,
                    status: 'failed',
                    status_detail: 'failed',
                    transactions: { payments: [{ id: 'PAY02TESTE', status: 'failed', status_detail: 'rejected_by_issuer' }] },
                },
            },
        }
        const order = await gateway.createOrder({
            idempotencyKey: 'pedido-3-create',
            externalReference: 'pedido-3',
            amountCents: 2590,
            payer: { email: 'ana@exemplo.com' },
            method: { kind: 'card', token: 'tok456', paymentMethodId: 'master', installments: 1 },
        })
        assert.equal(order.id, 'ORD02TESTE')
        assert.equal(outcomeOf(order), 'failed')
        assert.equal(order.statusDetail, 'rejected_by_issuer')
    })

    it('consulta, cancela e estorna nos caminhos certos', async () => {
        reply = { status: 200, body: CARD_ORDER }
        await gateway.getOrder('ORD/1')
        await gateway.cancelOrder('ORD1', 'k-cancel')
        await gateway.refundOrder('ORD1', 'k-refund')
        assert.deepEqual(
            received.map((r) => [r.method, r.url, r.headers['x-idempotency-key'] ?? null, r.body]),
            [
                ['GET', '/v1/orders/ORD%2F1', null, null],
                ['POST', '/v1/orders/ORD1/cancel', 'k-cancel', null],
                // sem valor no corpo: estorno total
                ['POST', '/v1/orders/ORD1/refund', 'k-refund', null],
            ]
        )
    })

    it('erro da API vira GatewayError com o código do Mercado Pago', async () => {
        reply = { status: 409, body: { errors: [{ code: 'cannot_cancel_order', message: 'não dá' }] } }
        await assert.rejects(gateway.cancelOrder('ORD1', 'k'), (error: unknown) => {
            assert.ok(error instanceof GatewayError)
            assert.equal(error.status, 409)
            assert.equal(error.code, 'cannot_cancel_order')
            assert.equal(error.isTransient, false)
            return true
        })

        reply = { status: 503, body: { message: 'indisponível' } }
        await assert.rejects(gateway.getOrder('ORD1'), (error: unknown) => error instanceof GatewayError && error.isTransient)
    })

    it('sem resposta vira erro transitório (status 0)', async () => {
        const offline = new MercadoPagoGateway({ accessToken: 'x', apiUrl: 'http://127.0.0.1:9' })
        await assert.rejects(offline.getOrder('ORD1'), (error: unknown) => {
            assert.ok(error instanceof GatewayError)
            assert.equal(error.status, 0)
            assert.equal(error.isTransient, true)
            return true
        })
    })
})

describe('outcomeOf', () => {
    it('traduz os estados da Orders API', () => {
        const cases: [string, string, string][] = [
            ['processed', 'accredited', 'approved'],
            ['processed', 'refunded', 'refunded'],
            ['processed', 'partially_refunded', 'refunded'],
            ['action_required', 'waiting_transfer', 'pending'],
            ['processing', 'in_process', 'pending'],
            ['created', '', 'pending'],
            ['failed', 'high_risk', 'failed'],
            ['canceled', 'expired', 'expired'],
            ['canceled', 'canceled_transaction', 'canceled'],
            ['refunded', 'refunded', 'refunded'],
        ]
        for (const [status, statusDetail, expected] of cases) {
            assert.equal(outcomeOf({ status, statusDetail }), expected, `${status}/${statusDetail}`)
        }
    })
})

describe('isValidWebhookSignature', () => {
    const secret = 'segredo'
    const nowMs = 1_704_908_010_000
    const sign = (manifest: string) => createHmac('sha256', secret).update(manifest).digest('hex')

    it('aceita o formato da documentação: id em minúsculas e ts em milissegundos', () => {
        const v1 = sign('id:ord01abc;request-id:req-1;ts:1704908010123;')
        const input = { signature: `ts=1704908010123,v1=${v1}`, requestId: 'req-1', dataId: 'ORD01ABC', secret, nowMs }
        assert.equal(isValidWebhookSignature(input), true)
        assert.equal(isValidWebhookSignature({ ...input, dataId: 'ORD01ABD' }), false)
        assert.equal(isValidWebhookSignature({ ...input, secret: 'outro' }), false)
    })

    it('aceita o formato do SDK oficial: id como veio e ts em segundos', () => {
        const v1 = sign('id:ORD01ABC;request-id:req-1;ts:1704908010;')
        const input = { signature: `ts=1704908010,v1=${v1}`, requestId: 'req-1', dataId: 'ORD01ABC', secret, nowMs }
        assert.equal(isValidWebhookSignature(input), true)
        assert.equal(isValidWebhookSignature({ ...input, dataId: 'ORD01ABD' }), false)
        assert.equal(isValidWebhookSignature({ ...input, requestId: 'req-2' }), false)
        assert.equal(isValidWebhookSignature({ ...input, secret: 'outro' }), false)
        // espaços e ordem diferentes no cabeçalho
        assert.equal(isValidWebhookSignature({ ...input, signature: ` v1=${v1} , ts=1704908010 ` }), true)
    })

    it('omite id e request-id quando não vêm', () => {
        const v1 = sign('ts:1704908010;')
        assert.equal(
            isValidWebhookSignature({ signature: `ts=1704908010,v1=${v1}`, requestId: '', dataId: undefined, secret, nowMs }),
            true
        )
    })

    it('recusa aviso com mais de 7 dias e cabeçalho malformado', () => {
        const weekMs = 7 * 24 * 60 * 60 * 1000
        const v1 = sign('id:1;ts:1704908010;')
        const base = { requestId: undefined, dataId: '1', secret }
        assert.equal(isValidWebhookSignature({ ...base, signature: `ts=1704908010,v1=${v1}`, nowMs: nowMs + weekMs + 1000 }), false)
        assert.equal(isValidWebhookSignature({ ...base, signature: `ts=1704908010,v1=${v1}`, nowMs: nowMs + weekMs - 1000 }), true)
        for (const signature of [undefined, '', `v1=${v1}`, 'ts=1704908010', `ts=abc,v1=${v1}`, `ts=1704908010,v1=${v1}00`]) {
            assert.equal(isValidWebhookSignature({ ...base, signature, nowMs }), false, String(signature))
        }
    })
})

const PIX_ORDER = {
    id: 'ORD01TESTE',
    type: 'online',
    status: 'action_required',
    status_detail: 'waiting_transfer',
    external_reference: 'pedido-1',
    total_amount: '18.79',
    transactions: {
        payments: [
            {
                id: 'PAY01TESTE',
                amount: '18.79',
                status: 'action_required',
                status_detail: 'waiting_transfer',
                payment_method: {
                    id: 'pix',
                    type: 'bank_transfer',
                    ticket_url: 'https://mp.test/ticket',
                    qr_code: '00020126copiaecola',
                    qr_code_base64: 'iVBORw0KGgo=',
                },
            },
        ],
    },
}

const CARD_ORDER = {
    id: 'ORD02TESTE',
    status: 'processed',
    status_detail: 'accredited',
    external_reference: 'pedido-2',
    transactions: { payments: [{ id: 'PAY02TESTE', payment_method: { id: 'master', type: 'credit_card' } }] },
}

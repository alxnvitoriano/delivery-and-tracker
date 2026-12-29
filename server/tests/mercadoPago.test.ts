import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { MercadoPagoClient } from '../src/services/MercadoPagoClient.js'
import { MercadoPagoGateway } from '../src/services/MercadoPagoGateway.js'
import { MercadoPagoOAuth } from '../src/services/MercadoPagoOAuth.js'
import { GatewayError, outcomeOf } from '../src/types/payment.js'
import { isValidWebhookSignature } from '../src/utils/webhookSignature.js'

interface Received {
    method: string
    url: string
    headers: IncomingHttpHeaders
    body: unknown
}

// API do Mercado Pago de mentira: grava a requisição e devolve a resposta combinada
describe('Mercado Pago (formato das requisições)', () => {
    let server: Server
    let client: MercadoPagoClient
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
        client = new MercadoPagoClient(`http://127.0.0.1:${port}`)
        gateway = new MercadoPagoGateway(client)
    })

    after(() => server.close())

    beforeEach(() => {
        received = []
        reply = { status: 201, body: PIX_PAYMENT }
    })

    describe('cobrança (Payments API)', () => {
        it('Pix: token da loja, taxa da plataforma e leitura do QR Code', async () => {
            const payment = await gateway.createPayment('token-da-loja', {
                idempotencyKey: 'pedido-1-create',
                externalReference: 'pedido-1',
                description: 'Pedido em X-Burguer',
                amountCents: 1879,
                applicationFeeCents: 99,
                payer: { email: 'ana@exemplo.com', firstName: 'Ana' },
                method: { kind: 'pix', expiresAt: new Date('2026-12-12T12:31:00.000Z') },
            })

            const [request] = received
            assert.equal(request?.method, 'POST')
            assert.equal(request?.url, '/v1/payments')
            assert.equal(request?.headers.authorization, 'Bearer token-da-loja')
            assert.equal(request?.headers['x-idempotency-key'], 'pedido-1-create')
            assert.deepEqual(request?.body, {
                transaction_amount: 18.79,
                application_fee: 0.99,
                description: 'Pedido em X-Burguer',
                external_reference: 'pedido-1',
                payer: { email: 'ana@exemplo.com', first_name: 'Ana' },
                payment_method_id: 'pix',
                date_of_expiration: '2026-12-12T12:31:00.000+00:00',
            })
            assert.deepEqual(payment, {
                id: '5466310457',
                status: 'pending',
                statusDetail: 'pending_waiting_transfer',
                externalReference: 'pedido-1',
                amountCents: 1879,
                pix: { qrCode: '00020126copiaecola', qrCodeBase64: 'iVBORw0KGgo=', ticketUrl: 'https://mp.test/ticket' },
            })
            assert.equal(outcomeOf(payment), 'pending')
        })

        it('cartão: token, bandeira e parcelas; a recusa volta no próprio pagamento', async () => {
            reply = {
                status: 201,
                body: { ...CARD_PAYMENT, status: 'rejected', status_detail: 'cc_rejected_insufficient_amount' },
            }
            const payment = await gateway.createPayment('token-da-loja', {
                idempotencyKey: 'pedido-2-create',
                externalReference: 'pedido-2',
                description: 'Pedido em X-Burguer',
                amountCents: 5000,
                applicationFeeCents: 99,
                payer: { email: 'ana@exemplo.com', identification: { type: 'CPF', number: '12345678909' } },
                method: { kind: 'card', token: 'tok123', paymentMethodId: 'master', installments: 1 },
            })
            assert.deepEqual(received[0]?.body, {
                transaction_amount: 50,
                application_fee: 0.99,
                description: 'Pedido em X-Burguer',
                external_reference: 'pedido-2',
                payer: { email: 'ana@exemplo.com', identification: { type: 'CPF', number: '12345678909' } },
                payment_method_id: 'master',
                token: 'tok123',
                installments: 1,
            })
            assert.equal(outcomeOf(payment), 'failed')
            assert.equal(payment.statusDetail, 'cc_rejected_insufficient_amount')
            assert.equal(payment.pix, null)
        })

        it('consulta, cancela e estorna nos caminhos certos', async () => {
            reply = { status: 200, body: CARD_PAYMENT }
            await gateway.getPayment('t', '12/3')
            await gateway.cancelPayment('t', '123', 'k-cancel')
            reply = { status: 201, body: { id: 1009042015, payment_id: 123, status: 'approved' } }
            assert.equal(await gateway.refundPayment('t', '123', 'k-refund'), 'refunded')
            assert.deepEqual(
                received.map((r) => [r.method, r.url, r.headers['x-idempotency-key'] ?? null, r.body]),
                [
                    ['GET', '/v1/payments/12%2F3', null, null],
                    ['PUT', '/v1/payments/123', 'k-cancel', { status: 'cancelled' }],
                    // sem valor no corpo: estorno total
                    ['POST', '/v1/payments/123/refunds', 'k-refund', {}],
                ]
            )
        })

        it('estorno em processamento não é estorno feito; recusado vira erro', async () => {
            reply = { status: 201, body: { id: 1, status: 'in_process' } }
            assert.equal(await gateway.refundPayment('t', '123', 'k'), 'processing')
            reply = { status: 201, body: { id: 1, status: 'rejected' } }
            await assert.rejects(gateway.refundPayment('t', '123', 'k'), (error: unknown) => {
                return error instanceof GatewayError && error.code === 'refund_rejected' && !error.isTransient
            })
        })

        it('erro da API vira GatewayError com o código da causa', async () => {
            reply = { status: 400, body: { message: 'x', error: 'bad_request', status: 400, cause: [{ code: 2062, description: 'Invalid card token' }] } }
            await assert.rejects(gateway.cancelPayment('t', '123', 'k'), (error: unknown) => {
                assert.ok(error instanceof GatewayError)
                assert.equal(error.status, 400)
                assert.equal(error.code, '2062')
                assert.equal(error.isTransient, false)
                assert.equal(error.isUnauthorized, false)
                return true
            })

            reply = { status: 401, body: { message: 'invalid access token', error: 'unauthorized', status: 401, cause: [] } }
            await assert.rejects(
                gateway.getPayment('t', '123'),
                (error: unknown) => error instanceof GatewayError && error.isUnauthorized && error.code === 'unauthorized'
            )

            reply = { status: 503, body: { message: 'indisponível' } }
            await assert.rejects(
                gateway.getPayment('t', '123'),
                (error: unknown) => error instanceof GatewayError && error.isTransient
            )
        })

        it('sem resposta vira erro transitório (status 0)', async () => {
            const offline = new MercadoPagoGateway(new MercadoPagoClient('http://127.0.0.1:9'))
            await assert.rejects(offline.getPayment('t', '123'), (error: unknown) => {
                assert.ok(error instanceof GatewayError)
                assert.equal(error.status, 0)
                assert.equal(error.isTransient, true)
                return true
            })
        })
    })

    describe('autorização da conta da loja (OAuth)', () => {
        const config = { authUrl: 'https://auth.mp.test', clientId: '4934', clientSecret: 'segredo', testMode: false }
        const tokens = {
            access_token: 'APP_USR-novo',
            token_type: 'Bearer',
            expires_in: 15552000,
            scope: 'offline_access payments write',
            user_id: 241983636,
            refresh_token: 'TG-novo',
            public_key: 'APP_USR-publica',
            live_mode: true,
        }

        it('manda o dono da loja para a página de autorização', () => {
            const url = new URL(
                new MercadoPagoOAuth(client, config).authorizationUrl({ state: 'abc.def', redirectUri: 'https://site.com/volta' })
            )
            assert.equal(url.origin + url.pathname, 'https://auth.mp.test/authorization')
            assert.deepEqual(Object.fromEntries(url.searchParams), {
                client_id: '4934',
                response_type: 'code',
                platform_id: 'mp',
                state: 'abc.def',
                redirect_uri: 'https://site.com/volta',
            })
        })

        it('troca o código e renova só com os parâmetros documentados, no corpo', async () => {
            reply = { status: 200, body: tokens }
            const oauth = new MercadoPagoOAuth(client, config)
            const expected = {
                providerUserId: '241983636',
                accessToken: 'APP_USR-novo',
                refreshToken: 'TG-novo',
                expiresInSeconds: 15552000,
                liveMode: true,
            }
            assert.deepEqual(await oauth.exchangeCode({ code: 'TG-1', redirectUri: 'https://site.com/volta' }), expected)
            assert.deepEqual(await oauth.refresh('TG-antigo'), expected)
            const client_ = { client_id: '4934', client_secret: 'segredo' }
            assert.deepEqual(
                received.map((r) => [r.method, r.url, r.headers.authorization ?? null, r.body]),
                [
                    [
                        'POST',
                        '/oauth/token',
                        null,
                        { ...client_, grant_type: 'authorization_code', code: 'TG-1', redirect_uri: 'https://site.com/volta' },
                    ],
                    ['POST', '/oauth/token', null, { ...client_, grant_type: 'refresh_token', refresh_token: 'TG-antigo' }],
                ]
            )
        })

        it('no modo de teste, pede credenciais de teste', async () => {
            reply = { status: 200, body: { ...tokens, live_mode: false } }
            const oauth = new MercadoPagoOAuth(client, { ...config, testMode: true })
            const credentials = await oauth.exchangeCode({ code: 'TG-1', redirectUri: 'https://site.com/volta' })
            assert.equal((received[0]?.body as { test_token?: string }).test_token, 'true')
            assert.equal(credentials.liveMode, false)
        })
    })
})

describe('outcomeOf', () => {
    it('traduz os estados da Payments API', () => {
        const cases: [string, string, string][] = [
            ['approved', 'accredited', 'approved'],
            // a loja devolveu só um item: o pedido segue pago
            ['approved', 'partially_refunded', 'approved'],
            ['in_mediation', 'pending', 'approved'],
            ['refunded', 'refunded', 'refunded'],
            ['charged_back', 'settled', 'refunded'],
            ['charged_back', 'reimbursed', 'approved'],
            ['pending', 'pending_waiting_transfer', 'pending'],
            ['in_process', 'pending_review_manual', 'pending'],
            ['authorized', 'pending_capture', 'pending'],
            ['rejected', 'cc_rejected_high_risk', 'failed'],
            ['cancelled', 'expired', 'expired'],
            ['cancelled', 'by_collector', 'canceled'],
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

const PIX_PAYMENT = {
    id: 5466310457,
    status: 'pending',
    status_detail: 'pending_waiting_transfer',
    external_reference: 'pedido-1',
    transaction_amount: 18.79,
    collector_id: 241983636,
    live_mode: true,
    point_of_interaction: {
        type: 'PIX',
        transaction_data: {
            qr_code: '00020126copiaecola',
            qr_code_base64: 'iVBORw0KGgo=',
            ticket_url: 'https://mp.test/ticket',
        },
    },
}

const CARD_PAYMENT = {
    id: 123,
    status: 'approved',
    status_detail: 'accredited',
    external_reference: 'pedido-2',
    transaction_amount: 50,
    point_of_interaction: { type: 'UNSPECIFIED' },
}

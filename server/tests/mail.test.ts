import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { PaymentMethod } from '../src/enums/OrderStatus.js'
import { BrevoMailService, MailDeliveryError } from '../src/services/BrevoMailService.js'
import type { OrderDetails } from '../src/repositories/OrderRepository.js'
import type {
    MailService,
    OrderMail,
    OrderUpdateMail,
    PartnerUpdateMail,
    StoreUpdateMail,
} from '../src/services/MailService.js'
import { OrderNotifier } from '../src/services/OrderNotifier.js'
import {
    escapeHtml,
    renderOrderUpdate,
    renderPartnerUpdate,
    renderPasswordReset,
    renderStoreUpdate,
} from '../src/utils/mailTemplates.js'

const TO = { name: 'Ana Cliente', email: 'ana@teste.com' }

const ORDER: OrderMail = {
    number: '#4000C3',
    url: 'http://localhost:5173/orders/abc',
    store: { name: 'Burguer do Zé', phone: '(73) 99999-0000' },
    customerName: 'Ana Cliente',
    items: [{ name: 'Banana Prata', unit: 'kg', options: [], quantity: 2, totalCents: 1380 }],
    subtotalCents: 1380,
    deliveryFeeCents: 499,
    platformFeeCents: 99,
    totalCents: 1978,
    paymentMethod: PaymentMethod.CASH,
    changeForCents: 5000,
    address: 'Rua das Flores, 120 - Teófilo Otoni/MG',
    deliveryCode: null,
    partnerName: null,
    cancelledBy: null,
    cancelReason: null,
    refund: null,
}

const orderMail = (kind: OrderUpdateMail['kind'], order: Partial<OrderMail> = {}): OrderUpdateMail => ({
    kind,
    to: TO,
    order: { ...ORDER, ...order },
})

describe('BrevoMailService', () => {
    let server: Server
    let baseUrl: string
    let received: { method?: string; url?: string; headers: IncomingHttpHeaders; body: string }[]
    let reply: { status: number; body: unknown }

    before(async () => {
        server = createServer((req, res) => {
            let body = ''
            req.on('data', (chunk: Buffer) => (body += chunk.toString()))
            req.on('end', () => {
                received.push({ method: req.method, url: req.url, headers: req.headers, body })
                res.writeHead(reply.status, { 'content-type': 'application/json' })
                res.end(JSON.stringify(reply.body))
            })
        })
        server.listen(0, '127.0.0.1')
        await once(server, 'listening')
        baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })

    after(() => server.close())

    beforeEach(() => {
        received = []
        reply = { status: 201, body: { messageId: '<123@relay.brevo.com>' } }
    })

    const service = () =>
        new BrevoMailService({ apiKey: 'chave-de-teste', apiUrl: baseUrl, sender: { name: 'MucuriFood', email: 'loja@teste.com' } })

    it('envia pela API transacional com a chave, o remetente e as duas versões do texto', async () => {
        await service().sendOrderUpdate(orderMail('received'))

        assert.equal(received.length, 1)
        const request = received[0]
        assert.equal(request?.method, 'POST')
        assert.equal(request?.url, '/v3/smtp/email')
        assert.equal(request?.headers['api-key'], 'chave-de-teste')
        assert.equal(request?.headers['content-type'], 'application/json')

        const body = JSON.parse(request?.body ?? '{}')
        assert.deepEqual(body.sender, { name: 'MucuriFood', email: 'loja@teste.com' })
        assert.deepEqual(body.to, [{ email: 'ana@teste.com', name: 'Ana Cliente' }])
        assert.equal(body.subject, 'Pedido #4000C3 recebido em Burguer do Zé')
        assert.match(body.htmlContent, /^<!DOCTYPE html>/)
        assert.match(body.textContent, /Taxa de serviço: R\$\s?0,99\nTotal: R\$\s?19,78/)
        assert.deepEqual(body.tags, ['pedido-received'])
    })

    it('a redefinição de senha leva o link nas duas versões', async () => {
        const resetUrl = 'http://localhost:5173/reset-password?token=abc'
        await service().sendPasswordReset({ to: TO, resetUrl, expiresInMinutes: 30 })

        const body = JSON.parse(received[0]?.body ?? '{}')
        assert.equal(body.subject, 'Redefinir sua senha do MucuriFood')
        assert.ok(body.textContent.includes(resetUrl))
        assert.ok(body.htmlContent.includes(`href="${escapeHtml(resetUrl)}"`))
        assert.deepEqual(body.tags, ['senha'])
    })

    it('resposta de erro vira MailDeliveryError com o código e a mensagem do Brevo', async () => {
        reply = { status: 400, body: { code: 'invalid_parameter', message: 'sender is not valid' } }
        await assert.rejects(service().sendOrderUpdate(orderMail('received')), (error: unknown) => {
            assert.ok(error instanceof MailDeliveryError)
            assert.equal(error.status, 400)
            assert.equal(error.code, 'invalid_parameter')
            assert.equal(error.detail, 'sender is not valid')
            assert.equal(error.message, 'Brevo respondeu 400 (invalid_parameter): sender is not valid')
            return true
        })
    })

    it('o 401 de IP bloqueado se diferencia do de chave errada pela mensagem', async () => {
        const ipMessage =
            'We have detected you are using an unrecognised IP address 203.0.113.7. If you performed this action make sure to add the new IP address in this link: https://app.brevo.com/security/authorised_ips'
        reply = { status: 401, body: { code: 'unauthorized', message: ipMessage } }
        await assert.rejects(service().sendPasswordReset({ to: TO, resetUrl: 'http://x/r', expiresInMinutes: 30 }), (error: unknown) => {
            assert.ok(error instanceof MailDeliveryError)
            assert.equal(error.code, 'unauthorized')
            assert.match(error.message, /^Brevo respondeu 401 \(unauthorized\): We have detected you are using an unrecognised IP address/)
            return true
        })

        reply = { status: 401, body: { code: 'unauthorized', message: 'Key not found' } }
        await assert.rejects(service().sendOrderUpdate(orderMail('received')), {
            message: 'Brevo respondeu 401 (unauthorized): Key not found',
        })
    })

    it('a mensagem vai para o log em uma linha, sem e-mails e com tamanho limitado', async () => {
        reply = { status: 400, body: { code: 'invalid_parameter', message: 'email ana@teste.com\nis not valid\r\n  for <loja@teste.com>' } }
        await assert.rejects(service().sendOrderUpdate(orderMail('received')), (error: unknown) => {
            assert.ok(error instanceof MailDeliveryError)
            assert.equal(error.detail, 'email [e-mail] is not valid for <[e-mail]>')
            assert.ok(!error.message.includes('ana@teste.com'))
            return true
        })

        reply = { status: 400, body: { code: 'invalid_parameter', message: 'x'.repeat(1000) } }
        await assert.rejects(service().sendOrderUpdate(orderMail('received')), (error: unknown) => {
            assert.ok(error instanceof MailDeliveryError)
            assert.equal(error.detail?.length, 300)
            assert.ok(error.detail?.endsWith('…'))
            return true
        })
    })

    it('sem mensagem, ou com um corpo inesperado, fica só o código', async () => {
        reply = { status: 402, body: { code: 'not_enough_credits' } }
        await assert.rejects(service().sendOrderUpdate(orderMail('received')), (error: unknown) => {
            assert.ok(error instanceof MailDeliveryError)
            assert.equal(error.detail, null)
            assert.equal(error.message, 'Brevo respondeu 402 (not_enough_credits)')
            return true
        })

        reply = { status: 502, body: '<html>Bad Gateway</html>' }
        await assert.rejects(service().sendOrderUpdate(orderMail('received')), {
            message: 'Brevo respondeu 502 (unknown)',
        })
    })
})

describe('OrderNotifier', () => {
    // só os campos que o aviso usa
    const order = {
        id: 'pedido-0000-4000c3',
        storeId: 'loja-1',
        store: { name: 'Burguer do Zé', phone: '' },
        user: { name: 'Ana Cliente', email: 'ana@teste.com' },
        items: [{ name: 'Banana Prata', unit: 'kg', options: [], quantity: 2, priceCents: 690 }],
        subtotalCents: 1380,
        deliveryFeeCents: 499,
        platformFeeCents: 99,
        totalCents: 1978,
        paymentMethod: PaymentMethod.CASH,
        changeForCents: null,
        shippingAddress: 'Rua das Flores, 120',
        shippingCity: 'Teófilo Otoni',
        shippingState: 'MG',
        deliveryCode: '482913',
        deliveryPartner: null,
        payment: null,
    } as unknown as OrderDetails

    // provedor que só termina quando o teste manda
    function slowMail(outcome: 'ok' | 'fail') {
        let finish = (): void => undefined
        const sent: OrderUpdateMail[] = []
        const mail: MailService = {
            sendPasswordReset: async () => undefined,
            sendStoreUpdate: async () => undefined,
            sendPartnerUpdate: async () => undefined,
            sendOrderUpdate: (update) =>
                new Promise<void>((resolve, reject) => {
                    sent.push(update)
                    finish = () => (outcome === 'ok' ? resolve() : reject(new Error('Brevo fora do ar')))
                }),
        }
        return { mail, sent, finish: () => finish() }
    }

    const settledWithin = async (promise: Promise<void>, ms: number): Promise<boolean> =>
        Promise.race([promise.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))])

    it('sem waitForDelivery, devolve sem esperar o provedor', async () => {
        const provider = slowMail('ok')
        const notifier = new OrderNotifier({ mail: provider.mail, appUrl: 'https://loja.com' })
        assert.equal(await settledWithin(notifier.received(order), 50), true)
        assert.equal(provider.sent.length, 1)
        provider.finish()
    })

    it('com waitForDelivery, só devolve depois do envio, e uma falha vira log', async () => {
        const provider = slowMail('fail')
        const logged: string[] = []
        const notifier = new OrderNotifier({
            mail: provider.mail,
            appUrl: 'https://loja.com',
            waitForDelivery: true,
            log: (message) => logged.push(message),
        })
        const waiting = notifier.outForDelivery(order)
        assert.equal(await settledWithin(waiting, 50), false)

        provider.finish()
        await waiting
        assert.equal(provider.sent[0]?.order.deliveryCode, '482913')
        assert.match(logged[0] ?? '', /Falha ao enviar o aviso "out_for_delivery"/)
    })
})

describe('modelos de e-mail', () => {
    it('pedido novo: para a loja, com o cliente, os itens, o pagamento e o link do painel', () => {
        const mail = renderOrderUpdate({
            kind: 'new_order',
            to: { name: 'Zé Lojista', email: 'ze@teste.com' },
            order: { ...ORDER, url: 'http://localhost:5173/painel/orders' },
        })
        assert.equal(mail.subject, 'Pedido novo #4000C3 em Burguer do Zé')
        assert.match(mail.text, /^Olá, Zé!\n\nAna fez um pedido de R\$ 19,78 em Burguer do Zé\. Confirme no painel/)
        assert.match(mail.text, /Pagamento: Dinheiro na entrega, troco para R\$ 50,00/)
        assert.match(mail.text, /Abra os pedidos: http:\/\/localhost:5173\/painel\/orders/)
        assert.match(mail.html, /Abrir os pedidos/)
    })

    it('pedido recebido: o cliente vê a loja e o telefone dela', () => {
        const mail = renderOrderUpdate(orderMail('received'))
        assert.match(mail.text, /Burguer do Zé já recebeu o seu pedido/)
        assert.match(mail.text, /Loja: Burguer do Zé, telefone \(73\) 99999-0000/)
        const noPhone = renderOrderUpdate(orderMail('received', { store: { name: 'Burguer do Zé', phone: '' } }))
        assert.match(noPhone.text, /Loja: Burguer do Zé\n/)
    })

    it('mostra os adicionais de cada item, um grupo por linha', () => {
        const options = ['Tamanho: 500 ml', 'Complementos: Granola, Leite em pó']
        const mail = renderOrderUpdate(
            orderMail('received', { items: [{ name: 'Açaí', unit: 'un', options, quantity: 1, totalCents: 2150 }] })
        )
        assert.match(mail.text, /1× Açaí \(un\): R\$\s?21,50\n {3}Tamanho: 500 ml\n {3}Complementos: Granola, Leite em pó\n/)
        assert.ok(mail.html.includes('Complementos: Granola, Leite em pó'))
    })

    it('escapa o que vem do cliente e da loja', () => {
        const html = renderOrderUpdate(
            orderMail('cancelled', {
                items: [
                    { name: '<script>alert(1)</script>', unit: 'un', options: ['Extra: <b>x</b>'], quantity: 1, totalCents: 100 },
                ],
                cancelledBy: 'store',
                cancelReason: 'Fechado "hoje" & amanhã',
            })
        ).html
        assert.ok(!html.includes('<script>'))
        assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
        assert.ok(html.includes('Extra: &lt;b&gt;x&lt;/b&gt;'))
        assert.ok(html.includes('Fechado &quot;hoje&quot; &amp; amanhã'))
    })

    it('pedido recebido na entrega mostra o troco; o pago online diz que está pago', () => {
        assert.match(renderOrderUpdate(orderMail('received')).text, /Dinheiro na entrega, troco para R\$\s?50,00/)
        const pix = renderOrderUpdate(orderMail('received', { paymentMethod: PaymentMethod.PIX, changeForCents: null }))
        assert.match(pix.text, /pagamento com pix foi aprovado/)
        assert.match(pix.text, /Pagamento: Pix \(pago\)/)
    })

    it('saiu para entrega leva o código e lembra se há algo a pagar', () => {
        const mail = renderOrderUpdate(orderMail('out_for_delivery', { deliveryCode: '482913', partnerName: 'Carlos Souza' }))
        assert.equal(mail.subject, 'Pedido #4000C3 saiu para entrega')
        assert.match(mail.text, /Carlos está levando o seu pedido/)
        assert.match(mail.text, /Código de entrega: 482913/)
        assert.match(mail.text, /Pague em dinheiro na entrega: o entregador leva troco para R\$\s?50,00/)
        const card = renderOrderUpdate(orderMail('out_for_delivery', { paymentMethod: PaymentMethod.CARD_ON_DELIVERY }))
        assert.match(card.text, /maquininha/)
        assert.ok(mail.html.includes('482913'))

        const paid = renderOrderUpdate(orderMail('out_for_delivery', { paymentMethod: PaymentMethod.CARD_ONLINE }))
        assert.match(paid.text, /já está pago/)
    })

    it('cancelamento: motivo só da loja e o estado do estorno', () => {
        const byCustomer = renderOrderUpdate(orderMail('cancelled', { cancelledBy: 'customer', cancelReason: null }))
        assert.match(byCustomer.text, /como você pediu/)
        assert.doesNotMatch(byCustomer.text, /Motivo|devolv/i)

        const refunded = renderOrderUpdate(
            orderMail('cancelled', { cancelledBy: 'store', cancelReason: 'Sem estoque', paymentMethod: PaymentMethod.PIX, refund: 'done' })
        )
        assert.match(refunded.text, /Burguer do Zé cancelou o seu pedido\.\nMotivo: Sem estoque/)
        assert.match(refunded.text, /Devolvemos R\$\s?19,78 para a conta que pagou o Pix/)

        const pending = renderOrderUpdate(
            orderMail('cancelled', { cancelledBy: 'store', paymentMethod: PaymentMethod.CARD_ONLINE, refund: 'pending' })
        )
        assert.match(pending.text, /Vamos devolver R\$\s?19,78 no mesmo cartão/)
    })

    it('a redefinição de senha cumprimenta pelo primeiro nome', () => {
        const mail = renderPasswordReset({ to: TO, resetUrl: 'http://x/reset?token=1', expiresInMinutes: 30 })
        assert.match(mail.text, /^Olá, Ana!/)
        assert.match(mail.text, /vale por 30 minutos/)
    })

    const storeMail = (extra: Partial<StoreUpdateMail>): StoreUpdateMail => ({
        kind: 'approved',
        to: { name: 'Carla Dona', email: 'carla@teste.com' },
        store: { name: 'Pastel & <Cia>', phone: '' },
        owner: null,
        reason: null,
        url: 'http://localhost:5173/painel/store',
        ...extra,
    })

    it('inscrição de loja: o ADMIN recebe o contato e o link para analisar', () => {
        const mail = renderStoreUpdate(
            storeMail({ kind: 'signup', owner: { name: 'Carla Dona', phone: '(73) 98888-1111' }, url: 'http://x/admin/stores' })
        )
        assert.equal(mail.subject, 'Nova loja para aprovar: Pastel & <Cia>')
        assert.match(mail.text, /Telefone da loja: não informado/)
        assert.match(mail.text, /Telefone do responsável: \(73\) 98888-1111/)
        assert.match(mail.text, /http:\/\/x\/admin\/stores/)
        assert.ok(mail.html.includes('Pastel &amp; &lt;Cia&gt;'))
        assert.ok(!mail.html.includes('<Cia>'))
    })

    it('decisões sobre a loja: o motivo só na recusa e na suspensão, sempre escapado', () => {
        assert.equal(renderStoreUpdate(storeMail({})).subject, 'Pastel & <Cia> foi aprovada!')
        assert.equal(renderStoreUpdate(storeMail({ kind: 'reactivated' })).subject, 'Pastel & <Cia> voltou para a vitrine')

        const rejected = renderStoreUpdate(storeMail({ kind: 'rejected', reason: 'Fotos <b>ruins</b>' }))
        assert.match(rejected.text, /Motivo: Fotos <b>ruins<\/b>/)
        assert.ok(rejected.html.includes('Fotos &lt;b&gt;ruins&lt;/b&gt;'))

        const suspended = renderStoreUpdate(storeMail({ kind: 'suspended', reason: 'Atrasos.' }))
        assert.match(suspended.text, /pedidos em andamento continuam/)
        assert.match(suspended.text, /Motivo: Atrasos\./)
        assert.doesNotMatch(renderStoreUpdate(storeMail({})).text, /Motivo/)
    })

    it('cadastro de entregador: a loja recebe o contato; ele, a decisão com o motivo', () => {
        const partnerMail = (extra: Partial<PartnerUpdateMail>): PartnerUpdateMail => ({
            kind: 'signup',
            to: { name: 'Carla Dona', email: 'carla@teste.com' },
            store: { name: 'Pastel & <Cia>' },
            partner: { name: 'João <Moto>', phone: '(73) 98888-1111', vehicle: 'Moto' },
            reason: null,
            url: 'http://x/painel/delivery-partners',
            ...extra,
        })
        const signup = renderPartnerUpdate(partnerMail({}))
        assert.equal(signup.subject, 'Novo entregador para aprovar: João <Moto>')
        assert.match(signup.text, /Telefone: \(73\) 98888-1111\nVeículo: Moto/)
        assert.match(signup.text, /http:\/\/x\/painel\/delivery-partners/)
        assert.ok(signup.html.includes('João &lt;Moto&gt;'))
        assert.ok(!signup.html.includes('<Moto>'))
        assert.match(renderPartnerUpdate(partnerMail({ kind: 'resubmitted' })).subject, /corrigiu o cadastro/)

        const approved = renderPartnerUpdate(partnerMail({ kind: 'approved', partner: null, url: 'http://x/delivery' }))
        assert.match(approved.text, /Pastel & <Cia> aprovou/)
        assert.doesNotMatch(approved.text, /Motivo/)
        const rejected = renderPartnerUpdate(partnerMail({ kind: 'rejected', partner: null, reason: 'Placa <b>errada</b>' }))
        assert.match(rejected.text, /Motivo: Placa <b>errada<\/b>/)
        assert.ok(rejected.html.includes('Placa &lt;b&gt;errada&lt;/b&gt;'))
    })
})

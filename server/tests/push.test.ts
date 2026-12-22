import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { Product } from '../src/generated/prisma/client.js'
import { MAX_PUSH_DEVICES_PER_USER } from '../src/repositories/PushSubscriptionRepository.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import {
    TEST_VAPID_PUBLIC_KEY,
    expectError,
    expectSuccess,
    startTestApp,
    type Session,
    type TestContext,
} from './support/testApp.js'

type Login = Session & { record: { id: string } }

// o que o navegador manda (subscription.toJSON()); as chaves têm o tamanho real
const P256DH = `B${'q'.repeat(86)}`
const AUTH = 'k'.repeat(22)
const FCM = 'https://fcm.googleapis.com/fcm/send/aparelho-'

const subscription = (endpoint: string, keys: Record<string, string> = { p256dh: P256DH, auth: AUTH }) => ({
    endpoint,
    expirationTime: null,
    keys,
})

// 38.9 -> "38,90"
const reais = (value: number): string => value.toFixed(2).replace('.', ',')

let ctx: TestContext

afterEach(async () => {
    await ctx.close()
})

const subscribe = (token: string, endpoint: string) =>
    ctx.request('POST', '/api/push/subscriptions', { token, body: subscription(endpoint) })

const ownerOf = (endpoint: string): string | undefined => ctx.repos.pushSubscriptions.subscriptions.get(endpoint)?.userId

describe('inscrição do aparelho nas notificações', () => {
    beforeEach(async () => {
        ctx = await startTestApp()
    })

    it('lojista e ADMIN recebem a chave pública; cliente e entregador não; sem login, 401', async () => {
        for (const role of [UserRole.LOJISTA, UserRole.ADMIN]) {
            const { accessToken } = await ctx.loginAs(role)
            const res = await ctx.request('GET', '/api/push/public-key', { token: accessToken })
            assert.deepEqual(expectSuccess(res, 200), { enabled: true, publicKey: TEST_VAPID_PUBLIC_KEY })
        }
        for (const role of [UserRole.CLIENTE, UserRole.ENTREGADOR]) {
            const { accessToken } = await ctx.loginAs(role)
            expectError(await ctx.request('GET', '/api/push/public-key', { token: accessToken }), 403, ErrorCode.FORBIDDEN)
            expectError(await subscribe(accessToken, `${FCM}1`), 403, ErrorCode.FORBIDDEN)
        }
        expectError(await ctx.request('GET', '/api/push/public-key'), 401, ErrorCode.UNAUTHENTICATED)
    })

    it('guarda o aparelho; o mesmo aparelho passa para quem ativou por último', async () => {
        const owner = await ctx.loginAs(UserRole.LOJISTA)
        const admin = await ctx.loginAs(UserRole.ADMIN)

        assert.deepEqual(expectSuccess(await subscribe(owner.accessToken, `${FCM}1`), 201), { subscribed: true })
        assert.equal(ownerOf(`${FCM}1`), owner.record.id)
        // ativar de novo no mesmo aparelho não duplica
        expectSuccess(await subscribe(owner.accessToken, `${FCM}1`), 201)
        assert.equal(ctx.repos.pushSubscriptions.subscriptions.size, 1)

        // outra conta entrou no mesmo navegador e ativou
        expectSuccess(await subscribe(admin.accessToken, `${FCM}1`), 201)
        assert.equal(ownerOf(`${FCM}1`), admin.record.id)
        assert.equal(ctx.repos.pushSubscriptions.subscriptions.size, 1)
    })

    it('só aceita os serviços de push dos navegadores, e as chaves no formato certo', async () => {
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        const refused = [
            'http://fcm.googleapis.com/fcm/send/x',
            'https://127.0.0.1/fcm/send/x',
            'https://api.interna.local/x',
            'https://fcm.googleapis.com.atacante.com/x',
            'https://fcm.googleapis.com:8443/fcm/send/x',
            'https://usuario@fcm.googleapis.com/fcm/send/x',
            'não é url',
        ]
        for (const endpoint of refused) {
            const error = expectError(await subscribe(accessToken, endpoint), 400, ErrorCode.VALIDATION_ERROR)
            assert.ok(error.details?.endpoint, `deveria recusar ${endpoint}`)
        }
        assert.equal(ctx.repos.pushSubscriptions.subscriptions.size, 0)

        const accepted = [
            `${FCM}chrome`,
            'https://updates.push.services.mozilla.com/wpush/v2/abc',
            'https://wns2-bl2p.notify.windows.com/w/?token=abc',
            'https://web.push.apple.com/QGuQyavXutnMH',
        ]
        for (const endpoint of accepted) expectSuccess(await subscribe(accessToken, endpoint), 201)

        const badKeys = await ctx.request('POST', '/api/push/subscriptions', {
            token: accessToken,
            body: subscription(`${FCM}2`, { p256dh: 'curta', auth: AUTH }),
        })
        assert.ok(expectError(badKeys, 400, ErrorCode.VALIDATION_ERROR).details?.['keys.p256dh'])
        const noKeys = await ctx.request('POST', '/api/push/subscriptions', {
            token: accessToken,
            body: { endpoint: `${FCM}3` },
        })
        assert.ok(expectError(noKeys, 400, ErrorCode.VALIDATION_ERROR).details?.keys)
        const extra = await ctx.request('POST', '/api/push/subscriptions', {
            token: accessToken,
            body: { ...subscription(`${FCM}4`), userId: 'outro' },
        })
        assert.ok(expectError(extra, 400, ErrorCode.VALIDATION_ERROR).details?.userId)
    })

    it(`guarda até ${MAX_PUSH_DEVICES_PER_USER} aparelhos por conta; o mais antigo sai`, async () => {
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        for (let i = 0; i <= MAX_PUSH_DEVICES_PER_USER; i += 1) {
            expectSuccess(await subscribe(accessToken, `${FCM}${i}`), 201)
        }
        assert.equal(ctx.repos.pushSubscriptions.subscriptions.size, MAX_PUSH_DEVICES_PER_USER)
        assert.equal(ownerOf(`${FCM}0`), undefined)
        assert.ok(ownerOf(`${FCM}${MAX_PUSH_DEVICES_PER_USER}`))
    })

    it('desligar apaga só o aparelho da própria conta', async () => {
        const owner = await ctx.loginAs(UserRole.LOJISTA)
        const other = await ctx.loginAs(UserRole.LOJISTA)
        expectSuccess(await subscribe(owner.accessToken, `${FCM}1`), 201)

        const unsubscribe = (token: string) =>
            ctx.request('DELETE', '/api/push/subscriptions', { token, body: { endpoint: `${FCM}1` } })
        assert.deepEqual(expectSuccess(await unsubscribe(other.accessToken), 200), { subscribed: false })
        assert.equal(ownerOf(`${FCM}1`), owner.record.id)

        expectSuccess(await unsubscribe(owner.accessToken), 200)
        assert.equal(ownerOf(`${FCM}1`), undefined)
    })
})

describe('servidor sem as chaves VAPID', () => {
    beforeEach(async () => {
        ctx = await startTestApp({ push: false })
    })

    it('avisa que está desligado e não guarda aparelhos; desligar continua funcionando', async () => {
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        const status = await ctx.request('GET', '/api/push/public-key', { token: accessToken })
        assert.deepEqual(expectSuccess(status, 200), { enabled: false, publicKey: null })

        expectError(await subscribe(accessToken, `${FCM}1`), 503, ErrorCode.PUSH_UNAVAILABLE)
        assert.equal(ctx.repos.pushSubscriptions.subscriptions.size, 0)
        const off = await ctx.request('DELETE', '/api/push/subscriptions', {
            token: accessToken,
            body: { endpoint: `${FCM}1` },
        })
        expectSuccess(off, 200)
    })
})

describe('notificação de pedido novo', () => {
    let customer: Login
    let addressId: string

    const product = (storeId: string, name: string, priceCents: number): Promise<Product> =>
        ctx.repos.products.create({
            storeId,
            name,
            description: '',
            priceCents,
            originalPriceCents: null,
            image: 'https://cdn.exemplo.com/produto.jpg',
            category: 'lanches',
            unit: 'un',
            stock: 10,
            isOrganic: false,
            isActive: true,
            searchText: name.toLowerCase(),
        })

    const place = async (item: Product) => {
        const res = await ctx.request('POST', '/api/orders', {
            token: customer.accessToken,
            body: { items: [{ productId: item.id, quantity: 2 }], addressId, paymentMethod: 'CASH' },
        })
        return expectSuccess<{ order: { id: string; status: string; total: number } }>(res, 201).order
    }

    beforeEach(async () => {
        ctx = await startTestApp()
        customer = await ctx.loginAs(UserRole.CLIENTE, { name: 'Ana Maria Cliente' })
        const res = await ctx.request('POST', '/api/addresses', {
            token: customer.accessToken,
            body: { label: 'Casa', address: 'Rua das Flores, 120', city: 'Mucuri', state: 'BA', zip: '45930-000', lat: -18.08, lng: -39.55 },
        })
        addressId = expectSuccess<{ address: { id: string } }>(res, 201).address.id
    })

    it('vai para os aparelhos dos lojistas da loja, com número, total e o link do painel', async () => {
        const store = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé', phone: '(73) 99999-0000' })
        const owner = await ctx.loginAs(UserRole.LOJISTA, { storeId: store.id })
        const otherStore = await ctx.loginAs(UserRole.LOJISTA, { storeId: PRIMARY_STORE_ID })
        const admin = await ctx.loginAs(UserRole.ADMIN)
        expectSuccess(await subscribe(owner.accessToken, `${FCM}dono-celular`), 201)
        expectSuccess(await subscribe(owner.accessToken, `${FCM}dono-computador`), 201)
        expectSuccess(await subscribe(otherStore.accessToken, `${FCM}outra-loja`), 201)
        expectSuccess(await subscribe(admin.accessToken, `${FCM}admin`), 201)

        const order = await place(await product(store.id, 'X-Burguer', 2500))

        // só o primeiro nome do cliente; o nome da loja só vai para o ADMIN
        const expected = {
            title: `Pedido novo #${order.id.slice(-6).toUpperCase()}`,
            body: `Ana · R$ ${reais(order.total)} · Dinheiro na entrega`,
            url: '/painel/orders',
            tag: `order-${order.id}`,
        }
        assert.deepEqual(ctx.push.to(`${FCM}dono-celular`), [expected])
        assert.deepEqual(ctx.push.to(`${FCM}dono-computador`), [expected])
        // lojista de outra loja e ADMIN (a loja tem dono) não recebem
        assert.deepEqual(ctx.push.to(`${FCM}outra-loja`), [])
        assert.deepEqual(ctx.push.to(`${FCM}admin`), [])
    })

    it('loja da plataforma (sem lojista): vai para os ADMINs, com o nome da loja', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        expectSuccess(await subscribe(admin.accessToken, `${FCM}admin`), 201)

        const order = await place(await product(PRIMARY_STORE_ID, 'Banana Prata', 690))

        assert.deepEqual(ctx.push.to(`${FCM}admin`), [
            {
                title: `Pedido novo #${order.id.slice(-6).toUpperCase()}`,
                body: `Ana · R$ ${reais(order.total)} · Dinheiro na entrega · MucuriFood`,
                url: '/admin/orders',
                tag: `order-${order.id}`,
            },
        ])
    })

    it('aparelho que cancelou as notificações (410) é apagado; uma falha no envio não derruba o pedido', async () => {
        const admin = await ctx.loginAs(UserRole.ADMIN)
        expectSuccess(await subscribe(admin.accessToken, `${FCM}cancelado`), 201)
        ctx.push.gone.add(`${FCM}cancelado`)
        const banana = await product(PRIMARY_STORE_ID, 'Banana Prata', 690)

        await place(banana)
        assert.equal(ownerOf(`${FCM}cancelado`), undefined)

        expectSuccess(await subscribe(admin.accessToken, `${FCM}novo`), 201)
        ctx.push.failNext = new Error('serviço de push fora do ar')
        const order = await place(banana)
        assert.equal(order.status, 'PENDING')
        // o e-mail sai mesmo assim, e o aparelho continua inscrito
        assert.equal(ctx.mail.ordersOf('new_order').length, 2)
        assert.equal(ownerOf(`${FCM}novo`), admin.record.id)
    })
})

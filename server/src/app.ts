import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express } from 'express'
import type { AppConfig } from './config/env.js'
import { AddressController } from './controllers/AddressController.js'
import { AuthController } from './controllers/AuthController.js'
import { GeoController } from './controllers/GeoController.js'
import { ImageController } from './controllers/ImageController.js'
import { OptionGroupController } from './controllers/OptionGroupController.js'
import { OrderController } from './controllers/OrderController.js'
import { PaymentAccountController } from './controllers/PaymentAccountController.js'
import { PaymentController } from './controllers/PaymentController.js'
import { ProductController } from './controllers/ProductController.js'
import { PushController } from './controllers/PushController.js'
import { ReviewController } from './controllers/ReviewController.js'
import { StoreController } from './controllers/StoreController.js'
import { UserController } from './controllers/UserController.js'
import { createAuthenticate } from './middlewares/authenticate.js'
import { createClientApp } from './middlewares/clientApp.js'
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js'
import {
    createAuthRateLimiters,
    createGeoRateLimiter,
    createImageRateLimiter,
    createLocationRateLimiter,
    createOrderRateLimiter,
    createSharedRateLimitStores,
} from './middlewares/rateLimiter.js'
import type { Repositories } from './repositories/index.js'
import { createAddressRouter } from './routes/address.routes.js'
import { createAuthRouter } from './routes/auth.routes.js'
import { createGeoRouter } from './routes/geo.routes.js'
import { createImageRouter } from './routes/image.routes.js'
import { createOptionGroupRouter } from './routes/optionGroup.routes.js'
import { createOrderRouter } from './routes/order.routes.js'
import { createPaymentRouter } from './routes/payment.routes.js'
import { createProductRouter } from './routes/product.routes.js'
import { createPushRouter } from './routes/push.routes.js'
import { createReviewRouter } from './routes/review.routes.js'
import { createShowcaseRouter, createStoreRouter, createStoresRouter } from './routes/store.routes.js'
import { createUserRouter } from './routes/user.routes.js'
import { AddressService } from './services/AddressService.js'
import { AuthService } from './services/AuthService.js'
import { CardAttemptLimiter } from './services/CardAttemptLimiter.js'
import { HttpGeoProvider, type GeoProvider } from './services/GeoProvider.js'
import { GeoService } from './services/GeoService.js'
import { ImageService } from './services/ImageService.js'
import { BlobImageStorage, type ImageStorage } from './services/ImageStorage.js'
import type { MailService } from './services/MailService.js'
import { MercadoPagoClient } from './services/MercadoPagoClient.js'
import { MercadoPagoGateway } from './services/MercadoPagoGateway.js'
import { MercadoPagoOAuth } from './services/MercadoPagoOAuth.js'
import { OptionGroupService } from './services/OptionGroupService.js'
import { OrderService } from './services/OrderService.js'
import { PaymentAccountService } from './services/PaymentAccountService.js'
import { PaymentService } from './services/PaymentService.js'
import { ProductService } from './services/ProductService.js'
import { WebPushSender, type PushSender } from './services/PushSender.js'
import { PushService } from './services/PushService.js'
import { ReviewService } from './services/ReviewService.js'
import { StoreService } from './services/StoreService.js'
import { TokenService } from './services/TokenService.js'
import { OrderNotifier } from './services/OrderNotifier.js'
import { PartnerNotifier } from './services/PartnerNotifier.js'
import { StoreNotifier } from './services/StoreNotifier.js'
import { UserService } from './services/UserService.js'
import type { PaymentGateway, SellerAuthGateway } from './types/payment.js'
import { systemClock, type Clock } from './utils/clock.js'
import { RefreshCookie } from './utils/refreshCookie.js'

export interface AppDependencies {
    config: AppConfig
    repositories: Repositories
    mailService: MailService
    clock?: Clock
    // ausente: Mercado Pago de verdade quando há credenciais; os testes passam um dublê
    paymentGateway?: PaymentGateway | null
    // o mesmo para a autorização das contas das lojas (OAuth)
    sellerAuth?: SellerAuthGateway | null
    // ausente: os serviços públicos de mapas (ViaCEP, Photon, OSRM); os testes passam um falso
    geoProvider?: GeoProvider
    // ausente: Web Push de verdade quando há chaves VAPID; os testes passam um falso
    pushSender?: PushSender | null
    // ausente: o Vercel Blob quando configurado; os testes passam um falso
    imageStorage?: ImageStorage | null
    // conferência dos pagamentos pendentes por timer (só num servidor sempre ligado: no
    // Vercel é a tarefa agendada, e os testes chamam a rota dela)
    backgroundJobs?: boolean
}

// conferência de Pix vencido e pagamentos pendentes
const PAYMENT_SWEEP_INTERVAL_MS = 60_000

// Monta a aplicação sem abrir porta: server.ts usa os repositórios do Prisma,
// e os testes usam repositórios em memória e um relógio controlado.
export function createApp({
    config,
    repositories,
    mailService,
    clock = systemClock,
    paymentGateway,
    sellerAuth,
    geoProvider,
    pushSender,
    imageStorage,
    backgroundJobs = false,
}: AppDependencies): Express {
    const tokenService = new TokenService(config.auth, clock)
    const userService = new UserService({
        users: repositories.users,
        refreshTokens: repositories.refreshTokens,
        stores: repositories.store,
        orders: repositories.orders,
        auth: config.auth,
        clock,
        // e-mails do cadastro de entregador: para a loja conferir, e a decisão dela
        partnerNotifier: new PartnerNotifier({
            mail: mailService,
            users: repositories.users,
            appUrl: config.appUrl,
            waitForDelivery: config.mail.waitForDelivery,
        }),
    })
    // e-mails da loja: inscrição nova (para a plataforma) e decisões (para os lojistas)
    const storeNotifier = new StoreNotifier({
        mail: mailService,
        users: repositories.users,
        appUrl: config.appUrl,
        waitForDelivery: config.mail.waitForDelivery,
    })
    const authService = new AuthService({
        ...repositories,
        userService,
        tokenService,
        mailService,
        auth: config.auth,
        appUrl: config.appUrl,
        clock,
        storeNotifier,
    })
    const authenticate = createAuthenticate({ tokenService, users: repositories.users })
    // limites de requisições contados no banco: valem entre todas as instâncias da API
    const rateLimitStores = createSharedRateLimitStores(repositories.rateLimits)

    const app = express()
    app.disable('x-powered-by')
    // cabeçalhos básicos de segurança, para a API e para o site
    app.use((_req, res, next) => {
        res.set({
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
        })
        if (config.nodeEnv === 'production') res.set('Strict-Transport-Security', 'max-age=15552000')
        next()
    })
    // necessário atrás de proxy (Render, Railway, Nginx) para o rate limit ver o IP real
    app.set('trust proxy', config.trustProxy)

    // só as origens do front configuradas; credentials libera o cookie do refresh token
    app.use(cors({ origin: config.corsOrigins, credentials: true }))
    app.use(express.json({ limit: '100kb' }))
    app.use(cookieParser())

    // usado pelo health check da hospedagem: responde sem tocar no banco
    app.get('/api/health', (_req, res) => {
        res.json({ success: true, data: { status: 'ok' } })
    })
    if (!config.clientDistDir) {
        app.get('/', (_req, res) => {
            res.send('Server is Live!')
        })
    }
    app.use(
        '/api/auth',
        createAuthRouter({
            controller: new AuthController(authService, new RefreshCookie(config.cookie)),
            authenticate,
            limiters: createAuthRateLimiters(config.rateLimit, rateLimitStores),
        })
    )
    app.use('/api/users', createUserRouter({ controller: new UserController(userService), authenticate }))
    const productService = new ProductService(repositories.products, repositories.store, repositories.optionGroups)
    const reviewController = new ReviewController(
        new ReviewService({ reviews: repositories.reviews, orders: repositories.orders, products: productService, clock })
    )
    app.use(
        '/api/products',
        createProductRouter({ controller: new ProductController(productService), reviews: reviewController, authenticate })
    )
    app.use(
        '/api/option-groups',
        createOptionGroupRouter({ controller: new OptionGroupController(new OptionGroupService(repositories)), authenticate })
    )
    app.use('/api/reviews', createReviewRouter({ controller: reviewController, authenticate }))
    app.use(
        '/api/addresses',
        createAddressRouter({ controller: new AddressController(new AddressService(repositories.addresses)), authenticate })
    )
    // endereço da loja, busca de CEP/endereço e rotas
    const geoService = new GeoService({
        provider: geoProvider ?? new HttpGeoProvider(config.geo),
        store: repositories.store,
        clock,
    })
    const storeController = new StoreController(
        new StoreService({ stores: repositories.store, notifier: storeNotifier, clock })
    )
    app.use('/api/store', createStoreRouter({ controller: storeController, authenticate }))
    // Mercado Pago: a conta de cada loja e, mais abaixo, as cobranças nela
    const mercadoPago = config.payments.mercadoPago
    const mercadoPagoClient = mercadoPago && new MercadoPagoClient(mercadoPago.apiUrl)
    const paymentAccountService = new PaymentAccountService({
        accounts: repositories.paymentAccounts,
        stores: repositories.store,
        auth:
            sellerAuth !== undefined
                ? sellerAuth
                : mercadoPago && mercadoPagoClient && new MercadoPagoOAuth(mercadoPagoClient, mercadoPago),
        config: mercadoPago,
        appUrl: config.appUrl,
        requireLiveMode: config.nodeEnv === 'production',
        clock,
    })
    app.use(
        '/api/stores',
        createStoresRouter({
            controller: storeController,
            paymentAccounts: new PaymentAccountController(paymentAccountService),
            authenticate,
        })
    )
    app.use('/api/showcase', createShowcaseRouter({ controller: storeController }))
    app.use(
        '/api/geo',
        createGeoRouter({
            controller: new GeoController(geoService),
            authenticate,
            limiter: createGeoRateLimiter(config.rateLimit.geoSearchPerMinute, rateLimitStores),
        })
    )

    // fotos dos produtos e logos das lojas
    const blob = config.images.blob
    const imageService = new ImageService({
        stores: repositories.store,
        storage: imageStorage !== undefined ? imageStorage : blob ? new BlobImageStorage(blob) : null,
    })
    app.use(
        '/api/images',
        createImageRouter({
            controller: new ImageController(imageService),
            authenticate,
            limiter: createImageRateLimiter(config.rateLimit.imageUploadsPerHour, rateLimitStores),
        })
    )

    // notificações do painel (pedido novo) nos aparelhos do lojista e do ADMIN
    const vapid = config.push.vapid
    const pushService = new PushService({
        subscriptions: repositories.pushSubscriptions,
        sender: pushSender !== undefined ? pushSender : vapid ? new WebPushSender(vapid) : null,
        publicKey: vapid?.publicKey ?? null,
    })
    app.use('/api/push', createPushRouter({ controller: new PushController(pushService), authenticate }))

    // e-mails ao cliente nos momentos principais do pedido, e o de pedido novo à loja
    // (por e-mail e, nos aparelhos que ativaram, por push)
    const orderNotifier = new OrderNotifier({
        mail: mailService,
        users: repositories.users,
        push: pushService,
        appUrl: config.appUrl,
        waitForDelivery: config.mail.waitForDelivery,
    })
    const paymentService = new PaymentService({
        orders: repositories.orders,
        notifier: orderNotifier,
        gateway:
            paymentGateway !== undefined ? paymentGateway : mercadoPagoClient && new MercadoPagoGateway(mercadoPagoClient),
        accounts: paymentAccountService,
        config: config.payments,
        clock,
    })
    if (backgroundJobs && paymentService.enabled) {
        setInterval(() => {
            paymentService
                .checkPending()
                .catch((error: unknown) => console.error('Conferência dos pagamentos pendentes falhou', error))
        }, PAYMENT_SWEEP_INTERVAL_MS).unref()
    }
    app.use(
        '/api/payments',
        createPaymentRouter({ controller: new PaymentController(paymentService, config.payments.checkSecret) })
    )

    const orderService = new OrderService({
        orders: repositories.orders,
        products: repositories.products,
        addresses: repositories.addresses,
        users: repositories.users,
        config: config.orders,
        payments: paymentService,
        notifier: orderNotifier,
        geo: geoService,
        store: repositories.store,
        clock,
    })
    app.use(
        '/api/orders',
        createOrderRouter({
            controller: new OrderController(
                orderService,
                new CardAttemptLimiter({
                    counters: repositories.rateLimits,
                    maxPerUser: config.rateLimit.cardRefusalsPerUser,
                    maxPerIp: config.rateLimit.cardRefusalsPerIp,
                })
            ),
            authenticate,
            orderLimiter: createOrderRateLimiter(config.rateLimit, rateLimitStores),
            locationLimiter: createLocationRateLimiter(config.rateLimit.locationPerMinute, rateLimitStores),
        })
    )

    if (config.clientDistDir) app.use(createClientApp(config.clientDistDir))

    app.use(notFoundHandler)
    app.use(errorHandler)
    return app
}

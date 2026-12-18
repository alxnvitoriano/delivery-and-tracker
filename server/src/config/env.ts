import { existsSync } from 'node:fs'
import path from 'node:path'
import { config as loadDotenv } from 'dotenv'

export type NodeEnv = 'development' | 'production' | 'test'
export type SameSiteOption = 'strict' | 'lax' | 'none'

export interface AuthConfig {
    accessTokenSecret: string
    accessTokenTtlSeconds: number
    refreshTokenTtlMs: number
    passwordResetTtlMs: number
    bcryptRounds: number
    // bloqueio da conta após senhas erradas seguidas (força bruta)
    maxFailedLoginAttempts: number
    lockoutDurationMs: number
}

// limites por IP nas rotas públicas de autenticação (na janela windowMs)
export interface RateLimitConfig {
    windowMs: number
    loginMax: number
    registerMax: number
    passwordResetMax: number
    sessionMax: number
    // envios da posição por entregador, por minuto
    locationPerMinute: number
    // buscas de CEP e de endereço por usuário, por minuto
    geoSearchPerMinute: number
}

export interface CookieConfig {
    secure: boolean
    sameSite: SameSiteOption
}

// Regras dos pedidos. Valores em centavos.
export interface OrdersConfig {
    deliveryFeeCents: number
    // frete grátis quando o subtotal passa deste valor
    freeDeliveryAboveCents: number
    // código de entrega: tentativas erradas seguidas até o bloqueio, e quanto ele dura
    deliveryCodeMaxAttempts: number
    deliveryCodeLockMs: number
}

// Conta do Mercado Pago. Credenciais de teste (usuário de teste) no
// desenvolvimento, de produção no ar; nunca no git.
export interface MercadoPagoConfig {
    accessToken: string
    // vai para o front, que gera o token do cartão no navegador
    publicKey: string
    // assinatura dos webhooks; sem ela, os avisos do Mercado Pago são recusados
    webhookSecret: string | null
    apiUrl: string
}

export interface PaymentsConfig {
    // null: pagamento online desligado (Pix e cartão online somem do checkout)
    mercadoPago: MercadoPagoConfig | null
    // prazo para pagar o Pix; depois o pedido é cancelado
    pixExpirationMinutes: number
    // parcelas do cartão online (1 = só à vista)
    cardMaxInstallments: number
}

// Conta do Brevo (e-mail transacional). O remetente precisa estar verificado
// no painel do Brevo (Remetentes e domínios); a chave nunca vai para o git.
export interface BrevoConfig {
    apiKey: string
    apiUrl: string
    sender: { name: string; email: string }
}

export interface MailConfig {
    // null: sem provedor (no desenvolvimento os e-mails vão para o terminal)
    brevo: BrevoConfig | null
    // espera o envio dos avisos de pedido antes de responder. Ligado no Vercel, onde a
    // função pode ser congelada logo depois da resposta e o e-mail se perderia.
    waitForDelivery: boolean
}

// Serviços públicos de mapas, sem chave: CEP (ViaCEP), busca de endereço (Photon,
// sobre o OpenStreetMap) e rotas (OSRM). O front só fala com a API, então trocar
// de serviço é trocar estas URLs (ou o GeoProvider).
export interface GeoConfig {
    cepUrl: string
    searchUrl: string
    routeUrl: string
    // os serviços do OpenStreetMap pedem que cada aplicação se identifique
    userAgent: string
    timeoutMs: number
}

export interface AppConfig {
    nodeEnv: NodeEnv
    port: number
    corsOrigins: string[]
    appUrl: string
    trustProxy: number
    cookie: CookieConfig
    auth: AuthConfig
    rateLimit: RateLimitConfig
    orders: OrdersConfig
    payments: PaymentsConfig
    mail: MailConfig
    geo: GeoConfig
    // pasta do build do front (client/dist); com ela, o mesmo serviço entrega o site
    clientDistDir?: string
}

const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS
const DEV_FRONTEND_URL = 'http://localhost:5173'

// Lê e valida as variáveis de ambiente uma única vez, na inicialização.
// Falha cedo, com a lista de problemas, em vez de quebrar no meio de uma requisição.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
    loadDotenv({ path: ['.env.local', '.env'], quiet: true })

    const errors: string[] = []
    const nodeEnv = parseNodeEnv(env.NODE_ENV, errors)
    const isProduction = nodeEnv === 'production'

    const accessTokenSecret = env.JWT_ACCESS_SECRET ?? ''
    if (accessTokenSecret.length < 32) {
        errors.push('JWT_ACCESS_SECRET é obrigatório e deve ter pelo menos 32 caracteres')
    }

    const corsOrigins = parseList(env.CORS_ORIGINS)
    // no Render, a URL pública do serviço (front e API na mesma origem)
    if (corsOrigins.length === 0 && env.RENDER_EXTERNAL_URL) corsOrigins.push(env.RENDER_EXTERNAL_URL)
    // no Vercel, o domínio de produção do projeto (vem sem o https://)
    if (corsOrigins.length === 0 && env.VERCEL_PROJECT_PRODUCTION_URL) {
        corsOrigins.push(`https://${env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//, '')}`)
    }
    if (corsOrigins.length === 0) {
        if (isProduction) errors.push('CORS_ORIGINS é obrigatório em produção')
        else corsOrigins.push(DEV_FRONTEND_URL)
    }

    const sameSite = parseSameSite(env.COOKIE_SAMESITE, errors)
    const secure = parseBoolean(env.COOKIE_SECURE, isProduction, 'COOKIE_SECURE', errors)
    if (sameSite === 'none' && !secure) {
        errors.push('COOKIE_SAMESITE=none exige COOKIE_SECURE=true')
    }

    const clientDistDir = env.CLIENT_DIST_DIR ? path.resolve(env.CLIENT_DIST_DIR) : undefined
    if (clientDistDir && !existsSync(path.join(clientDistDir, 'index.html'))) {
        errors.push(`CLIENT_DIST_DIR não tem index.html (rode o build do client): ${clientDistDir}`)
    }

    const config: AppConfig = {
        nodeEnv,
        port: parseInteger(env.PORT, 5000, 'PORT', { min: 1, max: 65535 }, errors),
        corsOrigins,
        appUrl: (env.APP_URL ?? corsOrigins[0] ?? DEV_FRONTEND_URL).replace(/\/+$/, ''),
        trustProxy: parseInteger(env.TRUST_PROXY, 0, 'TRUST_PROXY', { min: 0, max: 10 }, errors),
        cookie: { secure, sameSite },
        auth: {
            accessTokenSecret,
            accessTokenTtlSeconds:
                parseInteger(env.ACCESS_TOKEN_TTL_MINUTES, 15, 'ACCESS_TOKEN_TTL_MINUTES', { min: 1, max: 60 }, errors) * 60,
            refreshTokenTtlMs:
                parseInteger(env.REFRESH_TOKEN_TTL_DAYS, 7, 'REFRESH_TOKEN_TTL_DAYS', { min: 1, max: 90 }, errors) * DAY_MS,
            passwordResetTtlMs:
                parseInteger(env.PASSWORD_RESET_TTL_MINUTES, 30, 'PASSWORD_RESET_TTL_MINUTES', { min: 5, max: 1440 }, errors) *
                MINUTE_MS,
            bcryptRounds: parseInteger(env.BCRYPT_ROUNDS, 12, 'BCRYPT_ROUNDS', { min: 10, max: 15 }, errors),
            maxFailedLoginAttempts: 5,
            lockoutDurationMs: 15 * MINUTE_MS,
        },
        rateLimit: {
            windowMs: 15 * MINUTE_MS,
            loginMax: 10,
            registerMax: 10,
            passwordResetMax: 5,
            sessionMax: 60,
            locationPerMinute: 12,
            geoSearchPerMinute: 40,
        },
        orders: {
            deliveryFeeCents: parseMoney(env.DELIVERY_FEE, 499, 'DELIVERY_FEE', errors),
            freeDeliveryAboveCents: parseMoney(env.FREE_DELIVERY_ABOVE, 6000, 'FREE_DELIVERY_ABOVE', errors),
            deliveryCodeMaxAttempts: 5,
            deliveryCodeLockMs: 15 * MINUTE_MS,
        },
        payments: {
            mercadoPago: parseMercadoPago(env, isProduction, errors),
            // o Mercado Pago aceita de 30 minutos a 30 dias
            pixExpirationMinutes: parseInteger(env.PIX_EXPIRATION_MINUTES, 30, 'PIX_EXPIRATION_MINUTES', { min: 30, max: 1440 }, errors),
            cardMaxInstallments: parseInteger(env.CARD_MAX_INSTALLMENTS, 1, 'CARD_MAX_INSTALLMENTS', { min: 1, max: 12 }, errors),
        },
        mail: { brevo: parseBrevo(env, errors), waitForDelivery: Boolean(env.VERCEL) },
        geo: {
            cepUrl: urlOrDefault(env.GEO_CEP_URL, 'https://viacep.com.br'),
            searchUrl: urlOrDefault(env.GEO_SEARCH_URL, 'https://photon.komoot.io'),
            routeUrl: urlOrDefault(env.GEO_ROUTE_URL, 'https://router.project-osrm.org'),
            userAgent: 'MucuriFood/1.0 (+https://github.com/alxnvitoriano/delivery-and-tracker)',
            timeoutMs: 8000,
        },
        clientDistDir,
    }

    if (errors.length > 0) {
        throw new Error(`Configuração inválida:\n- ${errors.join('\n- ')}`)
    }
    return config
}

function parseNodeEnv(value: string | undefined, errors: string[]): NodeEnv {
    const nodeEnv = value ?? 'development'
    if (nodeEnv === 'development' || nodeEnv === 'production' || nodeEnv === 'test') return nodeEnv
    errors.push('NODE_ENV deve ser development, production ou test')
    return 'development'
}

function parseSameSite(value: string | undefined, errors: string[]): SameSiteOption {
    const sameSite = (value ?? 'strict').toLowerCase()
    if (sameSite === 'strict' || sameSite === 'lax' || sameSite === 'none') return sameSite
    errors.push('COOKIE_SAMESITE deve ser strict, lax ou none')
    return 'strict'
}

function parseBoolean(value: string | undefined, fallback: boolean, name: string, errors: string[]): boolean {
    if (value === undefined || value === '') return fallback
    if (value === 'true') return true
    if (value === 'false') return false
    errors.push(`${name} deve ser true ou false`)
    return fallback
}

function parseInteger(
    value: string | undefined,
    fallback: number,
    name: string,
    range: { min: number; max: number },
    errors: string[]
): number {
    if (value === undefined || value === '') return fallback
    const parsed = Number(value)
    if (!Number.isInteger(parsed) || parsed < range.min || parsed > range.max) {
        errors.push(`${name} deve ser um inteiro entre ${range.min} e ${range.max}`)
        return fallback
    }
    return parsed
}

// Valor em reais ("4.99"); devolve centavos
function parseMoney(value: string | undefined, fallbackCents: number, name: string, errors: string[]): number {
    if (value === undefined || value === '') return fallbackCents
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(value)) {
        errors.push(`${name} deve ser um valor em reais, como 4.99`)
        return fallbackCents
    }
    return Math.round(Number(value) * 100)
}

const MERCADO_PAGO_API_URL = 'https://api.mercadopago.com'

// Ligado com as duas credenciais; sem nenhuma, desligado (só pagamento na entrega)
function parseMercadoPago(env: NodeJS.ProcessEnv, isProduction: boolean, errors: string[]): MercadoPagoConfig | null {
    const accessToken = env.MERCADO_PAGO_ACCESS_TOKEN?.trim() ?? ''
    const publicKey = env.MERCADO_PAGO_PUBLIC_KEY?.trim() ?? ''
    const webhookSecret = env.MERCADO_PAGO_WEBHOOK_SECRET?.trim() || null
    if (accessToken === '' && publicKey === '') return null
    if (accessToken === '' || publicKey === '') {
        errors.push('MERCADO_PAGO_ACCESS_TOKEN e MERCADO_PAGO_PUBLIC_KEY vão juntos: informe os dois ou nenhum')
        return null
    }
    // sem webhook, um Pix pago com a página fechada só seria percebido na varredura
    if (isProduction && !webhookSecret) {
        errors.push('MERCADO_PAGO_WEBHOOK_SECRET é obrigatório em produção com o Mercado Pago ligado')
    }
    const apiUrl = (env.MERCADO_PAGO_API_URL?.trim() || MERCADO_PAGO_API_URL).replace(/\/+$/, '')
    return { accessToken, publicKey, webhookSecret, apiUrl }
}

const BREVO_API_URL = 'https://api.brevo.com'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Ligado com a chave e o remetente; sem nenhum dos dois, desligado
function parseBrevo(env: NodeJS.ProcessEnv, errors: string[]): BrevoConfig | null {
    const apiKey = env.BREVO_API_KEY?.trim() ?? ''
    const email = env.MAIL_FROM_EMAIL?.trim() ?? ''
    if (apiKey === '' && email === '') return null
    if (apiKey === '' || email === '') {
        errors.push('BREVO_API_KEY e MAIL_FROM_EMAIL vão juntos: informe os dois ou nenhum')
        return null
    }
    if (!EMAIL_PATTERN.test(email)) {
        errors.push('MAIL_FROM_EMAIL deve ser um e-mail válido (o remetente verificado no Brevo)')
        return null
    }
    const name = env.MAIL_FROM_NAME?.trim() || 'MucuriFood'
    const apiUrl = (env.BREVO_API_URL?.trim() || BREVO_API_URL).replace(/\/+$/, '')
    return { apiKey, apiUrl, sender: { name, email } }
}

const urlOrDefault = (value: string | undefined, fallback: string): string =>
    (value?.trim() || fallback).replace(/\/+$/, '')

function parseList(value: string | undefined): string[] {
    return (value ?? '')
        .split(',')
        .map((item) => item.trim().replace(/\/+$/, ''))
        .filter((item) => item.length > 0)
}

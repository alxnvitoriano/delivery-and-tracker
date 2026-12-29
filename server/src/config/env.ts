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
    // fotos enviadas por usuário, por hora
    imageUploadsPerHour: number
    // pedidos por cliente, em cada windowMs (contam também os que não deram certo)
    ordersMax: number
    // cartões recusados, por hora: por cliente e por IP. O do IP é mais folgado porque
    // no celular vários clientes da mesma operadora saem pelo mesmo IP
    cardRefusalsPerUser: number
    cardRefusalsPerIp: number
}

export interface CookieConfig {
    secure: boolean
    sameSite: SameSiteOption
}

// Regras dos pedidos. A taxa de entrega e o pedido mínimo são de cada loja.
export interface OrdersConfig {
    // código de entrega: tentativas erradas seguidas até o bloqueio, e quanto ele dura
    deliveryCodeMaxAttempts: number
    deliveryCodeLockMs: number
}

// Aplicação da plataforma no Mercado Pago (modelo Marketplace). A cobrança usa o
// token que cada loja autoriza (OAuth), guardado no banco; o da plataforma não
// entra aqui. Credenciais nunca vão para o git.
export interface MercadoPagoConfig {
    // da plataforma; vai para o front, que gera o token do cartão no navegador
    publicKey: string
    // identificam a aplicação quando uma loja autoriza a conta dela
    clientId: string
    clientSecret: string
    // cifra os tokens das lojas no banco; trocar obriga todas a conectar de novo
    tokenKey: string
    // assinatura dos webhooks; sem ela, os avisos do Mercado Pago são recusados
    webhookSecret: string | null
    apiUrl: string
    // página em que o dono da conta autoriza
    authUrl: string
    // as lojas conectadas ganham credenciais de teste (nunca em produção)
    testMode: boolean
}

export interface PaymentsConfig {
    // null: pagamento online desligado (Pix e cartão online somem do checkout)
    mercadoPago: MercadoPagoConfig | null
    // prazo para pagar o Pix; depois o pedido é cancelado
    pixExpirationMinutes: number
    // parcelas do cartão online (1 = só à vista)
    cardMaxInstallments: number
    // senha da tarefa agendada que confere os pagamentos pendentes (no Vercel);
    // null: a rota da tarefa não existe
    checkSecret: string | null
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

// Chaves VAPID do Web Push (notificações do painel no celular e no computador).
// Geradas uma vez (npx web-push generate-vapid-keys); trocar a chave pública
// invalida os aparelhos já inscritos. A privada nunca vai para o git.
export interface VapidConfig {
    publicKey: string
    privateKey: string
    // contato do dono do site para os serviços de push: mailto: ou https://
    subject: string
}

export interface PushConfig {
    // null: notificações desligadas (o painel esconde o botão de ativar)
    vapid: VapidConfig | null
}

// Vercel Blob, onde ficam as fotos dos produtos e as logos. No Vercel basta o id do
// armazenamento (o acesso usa o token que o próprio Vercel renova); fora dele, a chave.
export type BlobConfig = { token: string } | { storeId: string }

export interface ImagesConfig {
    // null: envio de fotos desligado (o painel mostra só o campo de link)
    blob: BlobConfig | null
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
    push: PushConfig
    images: ImagesConfig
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

    const appUrl = (env.APP_URL ?? corsOrigins[0] ?? DEV_FRONTEND_URL).replace(/\/+$/, '')

    const config: AppConfig = {
        nodeEnv,
        port: parseInteger(env.PORT, 5000, 'PORT', { min: 1, max: 65535 }, errors),
        corsOrigins,
        appUrl,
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
            imageUploadsPerHour: 100,
            ordersMax: 10,
            cardRefusalsPerUser: 5,
            cardRefusalsPerIp: 20,
        },
        orders: {
            deliveryCodeMaxAttempts: 5,
            deliveryCodeLockMs: 15 * MINUTE_MS,
        },
        payments: {
            mercadoPago: parseMercadoPago(env, isProduction, errors),
            // o Mercado Pago aceita de 30 minutos a 30 dias
            pixExpirationMinutes: parseInteger(env.PIX_EXPIRATION_MINUTES, 30, 'PIX_EXPIRATION_MINUTES', { min: 30, max: 1440 }, errors),
            cardMaxInstallments: parseInteger(env.CARD_MAX_INSTALLMENTS, 1, 'CARD_MAX_INSTALLMENTS', { min: 1, max: 12 }, errors),
            checkSecret: parseCheckSecret(env, errors),
        },
        mail: { brevo: parseBrevo(env, errors), waitForDelivery: Boolean(env.VERCEL) },
        push: { vapid: parseVapid(env, appUrl, errors) },
        images: { blob: parseBlob(env, errors) },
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

const MERCADO_PAGO_API_URL = 'https://api.mercadopago.com'
const MERCADO_PAGO_AUTH_URL = 'https://auth.mercadopago.com.br'
const TOKEN_KEY_MIN_LENGTH = 32

// Ligado com as quatro credenciais; sem nenhuma, desligado (só pagamento na entrega)
function parseMercadoPago(env: NodeJS.ProcessEnv, isProduction: boolean, errors: string[]): MercadoPagoConfig | null {
    const required = {
        MERCADO_PAGO_PUBLIC_KEY: env.MERCADO_PAGO_PUBLIC_KEY?.trim() ?? '',
        MERCADO_PAGO_CLIENT_ID: env.MERCADO_PAGO_CLIENT_ID?.trim() ?? '',
        MERCADO_PAGO_CLIENT_SECRET: env.MERCADO_PAGO_CLIENT_SECRET?.trim() ?? '',
        MERCADO_PAGO_TOKEN_KEY: env.MERCADO_PAGO_TOKEN_KEY?.trim() ?? '',
    }
    const missing = Object.entries(required).flatMap(([name, value]) => (value === '' ? [name] : []))
    if (missing.length === Object.keys(required).length) return null
    if (missing.length > 0) {
        errors.push(`Mercado Pago incompleto: falta ${missing.join(', ')} (informe as quatro ou nenhuma)`)
        return null
    }
    const tokenKey = required.MERCADO_PAGO_TOKEN_KEY
    if (tokenKey.length < TOKEN_KEY_MIN_LENGTH) {
        errors.push(`MERCADO_PAGO_TOKEN_KEY deve ter pelo menos ${TOKEN_KEY_MIN_LENGTH} caracteres`)
    }
    const webhookSecret = env.MERCADO_PAGO_WEBHOOK_SECRET?.trim() || null
    // sem webhook, um Pix pago com a página fechada só seria percebido na varredura
    if (isProduction && !webhookSecret) {
        errors.push('MERCADO_PAGO_WEBHOOK_SECRET é obrigatório em produção com o Mercado Pago ligado')
    }
    const testMode = env.MERCADO_PAGO_TEST_MODE?.trim() === 'true'
    // com credenciais de teste, um cartão de teste "pagaria" um pedido de verdade
    if (isProduction && testMode) errors.push('MERCADO_PAGO_TEST_MODE não vale em produção')
    return {
        publicKey: required.MERCADO_PAGO_PUBLIC_KEY,
        clientId: required.MERCADO_PAGO_CLIENT_ID,
        clientSecret: required.MERCADO_PAGO_CLIENT_SECRET,
        tokenKey,
        webhookSecret,
        apiUrl: (env.MERCADO_PAGO_API_URL?.trim() || MERCADO_PAGO_API_URL).replace(/\/+$/, ''),
        authUrl: (env.MERCADO_PAGO_AUTH_URL?.trim() || MERCADO_PAGO_AUTH_URL).replace(/\/+$/, ''),
        testMode,
    }
}

// O nome é o que o Vercel usa: com ela, as tarefas agendadas levam a senha no
// cabeçalho Authorization
const CHECK_SECRET_MIN_LENGTH = 32

function parseCheckSecret(env: NodeJS.ProcessEnv, errors: string[]): string | null {
    const secret = env.CRON_SECRET?.trim() || null
    if (secret !== null && secret.length < CHECK_SECRET_MIN_LENGTH) {
        errors.push(`CRON_SECRET deve ter pelo menos ${CHECK_SECRET_MIN_LENGTH} caracteres`)
    }
    return secret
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

// tamanho das chaves P-256 em base64url: pública 65 bytes, privada 32
const VAPID_PUBLIC_KEY_PATTERN = /^[A-Za-z0-9_-]{87}$/
const VAPID_PRIVATE_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/

// Ligado com as duas chaves; sem nenhuma, desligado. O contato (subject) padrão
// é o e-mail remetente; sem ele, a URL do site, se for https.
function parseVapid(env: NodeJS.ProcessEnv, appUrl: string, errors: string[]): VapidConfig | null {
    const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? ''
    const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? ''
    if (publicKey === '' && privateKey === '') return null
    if (publicKey === '' || privateKey === '') {
        errors.push('VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY vão juntas: informe as duas ou nenhuma')
        return null
    }
    if (!VAPID_PUBLIC_KEY_PATTERN.test(publicKey) || !VAPID_PRIVATE_KEY_PATTERN.test(privateKey)) {
        errors.push('VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY inválidas: gere com "npx web-push generate-vapid-keys"')
        return null
    }
    const mailFrom = env.MAIL_FROM_EMAIL?.trim() ?? ''
    const subject =
        env.VAPID_SUBJECT?.trim() ||
        (EMAIL_PATTERN.test(mailFrom) ? `mailto:${mailFrom}` : appUrl.startsWith('https://') ? appUrl : '')
    if (!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject) && !/^https:\/\/[^\s/]+/.test(subject)) {
        errors.push('VAPID_SUBJECT deve ser mailto:seu@email ou https://seu-site (ou defina MAIL_FROM_EMAIL)')
        return null
    }
    // o servidor de push da Apple recusa um contato em localhost
    if (/^https:\/\/localhost\b/.test(subject)) {
        errors.push('VAPID_SUBJECT não pode ser localhost: use mailto:seu@email')
        return null
    }
    return { publicKey, privateKey, subject }
}

const BLOB_TOKEN_PATTERN = /^vercel_blob_rw_\w+$/

// A chave vale em qualquer lugar. Só o id do armazenamento (que o Vercel cria ao
// conectá-lo ao projeto) serve dentro do Vercel; fora dele, sem a chave, fica desligado.
function parseBlob(env: NodeJS.ProcessEnv, errors: string[]): BlobConfig | null {
    const token = env.BLOB_READ_WRITE_TOKEN?.trim() ?? ''
    if (token !== '') {
        if (BLOB_TOKEN_PATTERN.test(token)) return { token }
        errors.push('BLOB_READ_WRITE_TOKEN inválido: copie a chave do armazenamento no painel do Vercel')
        return null
    }
    const storeId = env.BLOB_STORE_ID?.trim() ?? ''
    return env.VERCEL && storeId !== '' ? { storeId } : null
}

const urlOrDefault = (value: string | undefined, fallback: string): string =>
    (value?.trim() || fallback).replace(/\/+$/, '')

function parseList(value: string | undefined): string[] {
    return (value ?? '')
        .split(',')
        .map((item) => item.trim().replace(/\/+$/, ''))
        .filter((item) => item.length > 0)
}

import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import { loadConfig } from '../src/config/env.js'

// o mínimo para subir em produção (o segredo aqui é só de teste)
const production = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
    ...extra,
})

describe('configuração de produção', () => {
    it('no Render, sem CORS_ORIGINS, usa a URL pública do serviço como origem e link do app', () => {
        const config = loadConfig(production({ RENDER_EXTERNAL_URL: 'https://mucurifood.onrender.com' }))
        assert.deepEqual(config.corsOrigins, ['https://mucurifood.onrender.com'])
        assert.equal(config.appUrl, 'https://mucurifood.onrender.com')
        assert.deepEqual(config.cookie, { secure: true, sameSite: 'strict' })
    })

    it('CORS_ORIGINS informado vale mais que a URL do Render', () => {
        const config = loadConfig(
            production({ CORS_ORIGINS: 'https://mucurifood.com.br', RENDER_EXTERNAL_URL: 'https://x.onrender.com' })
        )
        assert.deepEqual(config.corsOrigins, ['https://mucurifood.com.br'])
    })

    it('fora do Render, continua exigindo CORS_ORIGINS', () => {
        assert.throws(() => loadConfig(production()), /CORS_ORIGINS é obrigatório em produção/)
    })

    it('CLIENT_DIST_DIR precisa ter o index.html do build', async () => {
        const dir = await mkdtemp(path.join(tmpdir(), 'mucurifood-config-'))
        try {
            const env = production({ CORS_ORIGINS: 'https://a.com', CLIENT_DIST_DIR: dir })
            assert.throws(() => loadConfig(env), /CLIENT_DIST_DIR não tem index.html/)

            await writeFile(path.join(dir, 'index.html'), '<!doctype html>')
            assert.equal(loadConfig(env).clientDistDir, path.resolve(dir))
        } finally {
            await rm(dir, { recursive: true, force: true })
        }
    })

    it('Mercado Pago: as quatro credenciais juntas, e o webhook obrigatório em produção', () => {
        const env = production({ CORS_ORIGINS: 'https://a.com' })
        assert.equal(loadConfig(env).payments.mercadoPago, null)
        assert.throws(
            () => loadConfig({ ...env, MERCADO_PAGO_PUBLIC_KEY: 'APP_USR-public', MERCADO_PAGO_CLIENT_ID: '4934' }),
            /falta MERCADO_PAGO_CLIENT_SECRET, MERCADO_PAGO_TOKEN_KEY/
        )
        const credentials = {
            MERCADO_PAGO_PUBLIC_KEY: 'APP_USR-public',
            MERCADO_PAGO_CLIENT_ID: '4934',
            MERCADO_PAGO_CLIENT_SECRET: 'segredo-da-aplicacao',
            MERCADO_PAGO_TOKEN_KEY: 'k'.repeat(32),
        }
        assert.throws(() => loadConfig({ ...env, ...credentials }), /MERCADO_PAGO_WEBHOOK_SECRET é obrigatório em produção/)

        const complete = { ...env, ...credentials, MERCADO_PAGO_WEBHOOK_SECRET: 'segredo' }
        assert.throws(() => loadConfig({ ...complete, MERCADO_PAGO_TOKEN_KEY: 'curta' }), /MERCADO_PAGO_TOKEN_KEY deve ter/)
        // cartão de teste não pode pagar pedido de verdade
        assert.throws(() => loadConfig({ ...complete, MERCADO_PAGO_TEST_MODE: 'true' }), /MERCADO_PAGO_TEST_MODE não vale/)

        assert.deepEqual(loadConfig(complete).payments, {
            mercadoPago: {
                publicKey: 'APP_USR-public',
                clientId: '4934',
                clientSecret: 'segredo-da-aplicacao',
                tokenKey: 'k'.repeat(32),
                webhookSecret: 'segredo',
                apiUrl: 'https://api.mercadopago.com',
                authUrl: 'https://auth.mercadopago.com.br',
                testMode: false,
            },
            pixExpirationMinutes: 30,
            cardMaxInstallments: 1,
            checkSecret: null,
        })
        // o Mercado Pago aceita Pix de 30 minutos a 30 dias
        assert.throws(() => loadConfig({ ...env, PIX_EXPIRATION_MINUTES: '10' }), /PIX_EXPIRATION_MINUTES/)
    })

    it('a senha da tarefa agendada (CRON_SECRET) é opcional, mas não pode ser curta', () => {
        const env = production({ CORS_ORIGINS: 'https://a.com' })
        assert.equal(loadConfig({ ...env, CRON_SECRET: ' ' }).payments.checkSecret, null)
        assert.equal(loadConfig({ ...env, CRON_SECRET: 's'.repeat(32) }).payments.checkSecret, 's'.repeat(32))
        assert.throws(() => loadConfig({ ...env, CRON_SECRET: 'curta' }), /CRON_SECRET deve ter pelo menos 32/)
    })

    it('no Vercel, usa o domínio de produção do projeto e espera o envio dos e-mails', () => {
        const env = production({ VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'mucurifood.vercel.app' })
        const config = loadConfig(env)
        assert.deepEqual(config.corsOrigins, ['https://mucurifood.vercel.app'])
        assert.equal(config.appUrl, 'https://mucurifood.vercel.app')
        assert.equal(config.mail.waitForDelivery, true)
        // CORS_ORIGINS informado continua valendo mais
        assert.deepEqual(loadConfig({ ...env, CORS_ORIGINS: 'https://mucurifood.com.br' }).corsOrigins, ['https://mucurifood.com.br'])
        // fora do Vercel, o aviso sai sem prender a resposta
        assert.equal(loadConfig(production({ CORS_ORIGINS: 'https://a.com' })).mail.waitForDelivery, false)
    })

    it('notificações (VAPID): as duas chaves juntas, no formato certo, com um contato aceito', () => {
        const env = production({ CORS_ORIGINS: 'https://mucurifood.com.br' })
        const keys = { VAPID_PUBLIC_KEY: `B${'x'.repeat(86)}`, VAPID_PRIVATE_KEY: 'y'.repeat(43) }
        // sem nenhuma, desligado
        assert.equal(loadConfig(env).push.vapid, null)
        assert.throws(() => loadConfig({ ...env, VAPID_PUBLIC_KEY: keys.VAPID_PUBLIC_KEY }), /vão juntas/)
        assert.throws(() => loadConfig({ ...env, ...keys, VAPID_PRIVATE_KEY: 'curta' }), /generate-vapid-keys/)

        // contato padrão: o e-mail remetente; sem ele, o site (https)
        const withMail = loadConfig({ ...env, ...keys, BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'loja@gmail.com' })
        assert.deepEqual(withMail.push.vapid, {
            publicKey: keys.VAPID_PUBLIC_KEY,
            privateKey: keys.VAPID_PRIVATE_KEY,
            subject: 'mailto:loja@gmail.com',
        })
        assert.equal(loadConfig({ ...env, ...keys }).push.vapid?.subject, 'https://mucurifood.com.br')
        assert.equal(
            loadConfig({ ...env, ...keys, VAPID_SUBJECT: 'mailto:dono@mucurifood.com.br' }).push.vapid?.subject,
            'mailto:dono@mucurifood.com.br'
        )

        // em desenvolvimento o site é http://localhost: sem e-mail, precisa do VAPID_SUBJECT
        const dev = { JWT_ACCESS_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres', ...keys }
        assert.throws(() => loadConfig(dev), /VAPID_SUBJECT deve ser/)
        assert.throws(() => loadConfig({ ...dev, VAPID_SUBJECT: 'https://localhost:5173' }), /não pode ser localhost/)
        assert.equal(loadConfig({ ...dev, VAPID_SUBJECT: 'mailto:eu@teste.com' }).push.vapid?.subject, 'mailto:eu@teste.com')
    })

    it('Brevo: chave e remetente juntos, com e-mail válido; o nome tem padrão', () => {
        const env = production({ CORS_ORIGINS: 'https://a.com' })
        // sem provedor continua subindo (os e-mails só não saem)
        assert.equal(loadConfig(env).mail.brevo, null)
        assert.throws(() => loadConfig({ ...env, BREVO_API_KEY: 'xkeysib-123' }), /BREVO_API_KEY e MAIL_FROM_EMAIL vão juntos/)
        assert.throws(() => loadConfig({ ...env, MAIL_FROM_EMAIL: 'loja@gmail.com' }), /vão juntos/)
        assert.throws(
            () => loadConfig({ ...env, BREVO_API_KEY: 'xkeysib-123', MAIL_FROM_EMAIL: 'loja' }),
            /MAIL_FROM_EMAIL deve ser um e-mail válido/
        )

        const config = loadConfig({ ...env, BREVO_API_KEY: ' xkeysib-123 ', MAIL_FROM_EMAIL: 'loja@gmail.com' })
        assert.deepEqual(config.mail.brevo, {
            apiKey: 'xkeysib-123',
            apiUrl: 'https://api.brevo.com',
            sender: { name: 'MucuriFood', email: 'loja@gmail.com' },
        })
        const named = loadConfig({ ...env, BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'loja@gmail.com', MAIL_FROM_NAME: 'Mucuri Foods' })
        assert.equal(named.mail.brevo?.sender.name, 'Mucuri Foods')
    })

    it('fotos: a chave vale em qualquer lugar; só o id do armazenamento, apenas no Vercel', () => {
        const env = production({ CORS_ORIGINS: 'https://a.com' })
        assert.equal(loadConfig(env).images.blob, null)

        const token = 'vercel_blob_rw_loja_segredo'
        assert.deepEqual(loadConfig({ ...env, BLOB_READ_WRITE_TOKEN: ` ${token} ` }).images.blob, { token })
        assert.throws(() => loadConfig({ ...env, BLOB_READ_WRITE_TOKEN: 'outra-chave' }), /BLOB_READ_WRITE_TOKEN inválido/)

        const store = { BLOB_STORE_ID: 'store_loja' }
        assert.equal(loadConfig({ ...env, ...store }).images.blob, null)
        assert.deepEqual(loadConfig({ ...env, ...store, VERCEL: '1' }).images.blob, { storeId: 'store_loja' })
        assert.deepEqual(loadConfig({ ...env, ...store, VERCEL: '1', BLOB_READ_WRITE_TOKEN: token }).images.blob, { token })
    })

    it('sem CLIENT_DIST_DIR, a API não entrega o front', () => {
        assert.equal(loadConfig(production({ CORS_ORIGINS: 'https://a.com' })).clientDistDir, undefined)
    })
})

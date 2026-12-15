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

    it('sem CLIENT_DIST_DIR, a API não entrega o front', () => {
        assert.equal(loadConfig(production({ CORS_ORIGINS: 'https://a.com' })).clientDistDir, undefined)
    })
})

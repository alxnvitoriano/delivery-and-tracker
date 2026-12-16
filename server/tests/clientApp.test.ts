import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { startTestApp, type TestContext } from './support/testApp.js'

// Front e API no mesmo serviço (produção): o build do Vite sai do Express
describe('entrega do front pelo servidor (CLIENT_DIST_DIR)', () => {
    let ctx: TestContext
    let distDir: string
    const get = (pathname: string, method = 'GET') => fetch(`${ctx.baseUrl}${pathname}`, { method })

    before(async () => {
        distDir = await mkdtemp(path.join(tmpdir(), 'mucurifood-dist-'))
        await mkdir(path.join(distDir, 'assets'))
        await writeFile(path.join(distDir, 'index.html'), '<!doctype html><div id="root"></div>')
        await writeFile(path.join(distDir, 'assets', 'index-abc123.js'), 'console.log(1)')
        await writeFile(path.join(distDir, 'favicon.svg'), '<svg></svg>')
        ctx = await startTestApp({ clientDistDir: distDir })
    })

    after(async () => {
        await ctx.close()
        await rm(distDir, { recursive: true, force: true })
    })

    it('a raiz e as rotas do React Router recebem o index.html, sem cache', async () => {
        for (const pathname of ['/', '/orders/123', '/admin/products', '/account']) {
            const res = await get(pathname)
            assert.equal(res.status, 200, pathname)
            assert.match(res.headers.get('content-type') ?? '', /text\/html/)
            assert.equal(res.headers.get('cache-control'), 'no-cache')
            assert.match(await res.text(), /id="root"/)
        }
    })

    it('arquivos com hash têm cache longo; os outros, curto', async () => {
        const asset = await get('/assets/index-abc123.js')
        assert.equal(asset.status, 200)
        assert.match(asset.headers.get('cache-control') ?? '', /max-age=31536000.*immutable/)
        assert.equal(await asset.text(), 'console.log(1)')

        const icon = await get('/favicon.svg')
        assert.equal(icon.status, 200)
        assert.equal(icon.headers.get('cache-control'), 'public, max-age=3600')
    })

    it('asset que não existe é 404 em JSON, não a página do app', async () => {
        const res = await get('/assets/index-antigo.js')
        assert.equal(res.status, 404)
        const body = (await res.json()) as { error: { code: string } }
        assert.equal(body.error.code, 'NOT_FOUND')
    })

    it('rotas /api continuam com a API: health, 404 em JSON e métodos de escrita', async () => {
        const health = await get('/api/health')
        assert.equal(health.status, 200)
        assert.deepEqual(await health.json(), { success: true, data: { status: 'ok' } })

        for (const [pathname, method] of [
            ['/api/nao-existe', 'GET'],
            ['/api', 'GET'],
            ['/orders', 'POST'],
        ] as const) {
            const res = await get(pathname, method)
            assert.equal(res.status, 404, `${method} ${pathname}`)
            assert.match(res.headers.get('content-type') ?? '', /application\/json/)
        }
    })

    it('manda os cabeçalhos básicos de segurança', async () => {
        for (const pathname of ['/', '/api/health']) {
            const res = await get(pathname)
            assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
            assert.equal(res.headers.get('x-frame-options'), 'DENY')
            assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin')
            // HSTS só em produção (o teste roda com NODE_ENV=test)
            assert.equal(res.headers.get('strict-transport-security'), null)
        }
    })
})

describe('sem CLIENT_DIST_DIR (desenvolvimento)', () => {
    it('a raiz continua respondendo e as rotas do front são 404', async () => {
        const ctx = await startTestApp()
        try {
            const root = await fetch(`${ctx.baseUrl}/`)
            assert.equal(await root.text(), 'Server is Live!')
            assert.equal((await fetch(`${ctx.baseUrl}/orders/123`)).status, 404)
            assert.equal((await fetch(`${ctx.baseUrl}/api/health`)).status, 200)
        } finally {
            await ctx.close()
        }
    })
})

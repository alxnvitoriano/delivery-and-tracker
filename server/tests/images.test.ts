import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, it, mock } from 'node:test'
import { StoreStatus } from '../src/enums/StoreStatus.js'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import { BlobImageStorage } from '../src/services/ImageStorage.js'
import { IMAGE_MAX_BYTES } from '../src/validators/image.validator.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import { expectError, expectSuccess, startTestApp, type TestContext, type TestOverrides } from './support/testApp.js'

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

// só os primeiros bytes importam para reconhecer o formato
const bytes = (...parts: (string | number[])[]): Uint8Array<ArrayBuffer> =>
    new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part)))))

const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0], 'foto')
const PNG = bytes([0x89], 'PNG\r\n', [0x1a], '\n', 'foto')
const WEBP = bytes('RIFF', [4, 0, 0, 0], 'WEBPVP8 ')

let ctx: TestContext

const start = async (overrides?: TestOverrides) => {
    ctx = await startTestApp(overrides)
    return ctx
}

const send = (token: string | undefined, data: Uint8Array<ArrayBuffer>, contentType = 'image/jpeg', query = '') =>
    ctx.request('POST', `/api/images${query}`, { token, bytes: data, headers: { 'content-type': contentType } })

describe('envio de fotos', () => {
    afterEach(async () => {
        mock.restoreAll()
        await ctx.close()
    })

    it('guarda a foto na pasta da loja do lojista e devolve o endereço', async () => {
        await start()
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        const { url } = expectSuccess<{ url: string }>(await send(accessToken, JPEG), 201)

        const [file] = ctx.images.saved
        assert.ok(file)
        assert.match(file.path, new RegExp(`^stores/${PRIMARY_STORE_ID}/${UUID}\\.jpg$`))
        assert.equal(url, `https://fotos.teste/${file.path}`)
        assert.equal(file.contentType, 'image/jpeg')
        assert.deepEqual(new Uint8Array(file.data), JPEG)
    })

    it('o formato sai do conteúdo do arquivo, não do Content-Type', async () => {
        await start()
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        expectSuccess(await send(accessToken, PNG, 'image/jpeg'), 201)
        expectSuccess(await send(accessToken, WEBP, 'image/webp'), 201)
        assert.deepEqual(
            ctx.images.saved.map(({ contentType, path }) => [contentType, path.split('.').pop()]),
            [
                ['image/png', 'png'],
                ['image/webp', 'webp'],
            ]
        )
    })

    it('recusa o que não é foto: SVG, HTML disfarçado de JPG, corpo vazio e JSON', async () => {
        await start()
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        const refused = [
            await send(accessToken, bytes('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml'),
            await send(accessToken, bytes('<html><script>alert(1)</script></html>')),
            await send(accessToken, bytes()),
            await ctx.request('POST', '/api/images', { token: accessToken, body: { image: 'https://a.com/x.jpg' } }),
        ]
        for (const res of refused) {
            const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)
            assert.deepEqual(error.details, { image: 'Envie uma foto em JPG, PNG ou WebP.' })
        }
        assert.equal(ctx.images.saved.length, 0)
    })

    it('recusa acima de 2 MB e aceita exatamente 2 MB', async () => {
        await start()
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        const sized = (size: number) => {
            const data = new Uint8Array(size)
            data.set(JPEG)
            return data
        }
        expectSuccess(await send(accessToken, sized(IMAGE_MAX_BYTES)), 201)
        expectError(await send(accessToken, sized(IMAGE_MAX_BYTES + 1)), 413, ErrorCode.PAYLOAD_TOO_LARGE)
        assert.equal(ctx.images.saved.length, 1)
    })

    it('só quem cuida de loja envia: cliente e entregador 403, sem login 401', async () => {
        await start()
        for (const role of [UserRole.CLIENTE, UserRole.ENTREGADOR]) {
            const { accessToken } = await ctx.loginAs(role)
            expectError(await send(accessToken, JPEG), 403, ErrorCode.FORBIDDEN)
            expectError(await ctx.request('GET', '/api/images/status', { token: accessToken }), 403, ErrorCode.FORBIDDEN)
        }
        expectError(await send(undefined, JPEG), 401, ErrorCode.UNAUTHENTICATED)
        assert.equal(ctx.images.saved.length, 0)
    })

    it('o lojista não envia para outra loja; o ADMIN escolhe a loja, ou usa a principal', async () => {
        await start()
        const other = ctx.repos.store.add({ slug: 'outra', name: 'Outra', status: StoreStatus.ACTIVE, isOpen: true })
        const lojista = await ctx.loginAs(UserRole.LOJISTA)
        expectError(await send(lojista.accessToken, JPEG, 'image/jpeg', `?storeId=${other.id}`), 404, ErrorCode.NOT_FOUND)

        const admin = await ctx.loginAs(UserRole.ADMIN)
        expectSuccess(await send(admin.accessToken, JPEG, 'image/jpeg', `?storeId=${other.id}`), 201)
        expectSuccess(await send(admin.accessToken, JPEG), 201)
        assert.deepEqual(
            ctx.images.saved.map(({ path }) => path.split('/')[1]),
            [other.id, PRIMARY_STORE_ID]
        )

        const unknown = '?storeId=00000000-0000-4000-8000-000000000000'
        expectError(await send(admin.accessToken, JPEG, 'image/jpeg', unknown), 404, ErrorCode.NOT_FOUND)
        expectError(await send(admin.accessToken, JPEG, 'image/jpeg', '?storeId=../x'), 400, ErrorCode.VALIDATION_ERROR)
    })

    it('limita os envios por usuário', async () => {
        await start({ rateLimit: { imageUploadsPerHour: 2 } })
        const first = await ctx.loginAs(UserRole.LOJISTA)
        const second = await ctx.loginAs(UserRole.LOJISTA)
        expectSuccess(await send(first.accessToken, JPEG), 201)
        expectSuccess(await send(first.accessToken, JPEG), 201)
        expectError(await send(first.accessToken, JPEG), 429, ErrorCode.RATE_LIMITED)
        expectSuccess(await send(second.accessToken, JPEG), 201)
    })

    it('armazenamento fora do ar: 503 com mensagem clara, e o motivo só no log', async () => {
        const logged: string[] = []
        mock.method(console, 'error', (message: unknown) => logged.push(String(message)))
        await start()
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        ctx.images.willFail()
        const error = expectError(await send(accessToken, JPEG), 503, ErrorCode.IMAGE_STORAGE_UNAVAILABLE)
        assert.equal(error.message, 'Não foi possível guardar a foto agora. Tente de novo em instantes.')
        assert.ok(logged.includes('[fotos] Falha ao guardar a foto'))
    })

    it('o painel sabe que o envio está ligado', async () => {
        await start()
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        const status = await ctx.request('GET', '/api/images/status', { token: accessToken })
        assert.deepEqual(expectSuccess(status, 200), { enabled: true })
    })

    it('sem armazenamento configurado: o painel sabe que está desligado e o envio dá 503', async () => {
        mock.method(console, 'error', () => {})
        await start({ images: false })
        const { accessToken } = await ctx.loginAs(UserRole.LOJISTA)
        const status = await ctx.request('GET', '/api/images/status', { token: accessToken })
        assert.deepEqual(expectSuccess(status, 200), { enabled: false })
        expectError(await send(accessToken, JPEG), 503, ErrorCode.IMAGE_STORAGE_UNAVAILABLE)
    })
})

describe('Vercel Blob', () => {
    it('envia a foto como pública, com o tipo certo e um ano de cache', async () => {
        const received: { method?: string; url?: string; headers: IncomingHttpHeaders; body: Buffer }[] = []
        const url = 'https://loja.public.blob.vercel-storage.com/stores/a/foto.jpg'
        const api = createServer(async (req, res) => {
            const chunks: Buffer[] = []
            for await (const chunk of req) chunks.push(chunk as Buffer)
            received.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) })
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ url, downloadUrl: url, pathname: 'stores/a/foto.jpg', contentType: 'image/jpeg' }))
        })
        api.listen(0, '127.0.0.1')
        await once(api, 'listening')
        const previous = process.env.VERCEL_BLOB_API_URL
        process.env.VERCEL_BLOB_API_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`
        try {
            const storage = new BlobImageStorage({ token: 'vercel_blob_rw_loja_segredo' })
            const saved = await storage.save({ path: 'stores/a/foto.jpg', contentType: 'image/jpeg', data: Buffer.from(JPEG) })
            assert.equal(saved, url)

            const [request] = received
            assert.ok(request)
            assert.equal(received.length, 1)
            assert.equal(request.method, 'PUT')
            assert.match(decodeURIComponent(request.url ?? ''), /stores\/a\/foto\.jpg/)
            assert.equal(request.headers.authorization, 'Bearer vercel_blob_rw_loja_segredo')
            assert.equal(request.headers['x-vercel-blob-access'], 'public')
            assert.equal(request.headers['x-content-type'], 'image/jpeg')
            assert.equal(request.headers['x-cache-control-max-age'], String(365 * 24 * 60 * 60))
            assert.deepEqual(new Uint8Array(request.body), JPEG)
        } finally {
            if (previous === undefined) delete process.env.VERCEL_BLOB_API_URL
            else process.env.VERCEL_BLOB_API_URL = previous
            api.closeAllConnections()
            api.close()
        }
    })
})

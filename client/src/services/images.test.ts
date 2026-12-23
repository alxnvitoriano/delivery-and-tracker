import { afterEach, describe, expect, it, vi } from 'vitest'
import { request } from './api'
import { uploadImage } from './images'

const respond = (data: unknown) =>
    vi.fn<typeof fetch>(async () =>
        Response.json({ success: true, data }, { status: 201 })
    )

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('envio de fotos para a API', () => {
    it('manda a foto em binário, com o tipo dela e a loja na URL', async () => {
        const fetchMock = respond({ url: 'https://fotos.teste/a.jpg' })
        vi.stubGlobal('fetch', fetchMock)
        const photo = new Blob(['foto'], { type: 'image/jpeg' })

        expect(await uploadImage(photo, 's2')).toBe('https://fotos.teste/a.jpg')
        const [url, init] = fetchMock.mock.calls[0]
        expect(url).toBe('/api/images?storeId=s2')
        expect(init?.method).toBe('POST')
        expect(init?.body).toBe(photo)
        expect(init?.headers).toMatchObject({ 'Content-Type': 'image/jpeg' })
    })

    it('os outros corpos continuam em JSON', async () => {
        const fetchMock = respond({})
        vi.stubGlobal('fetch', fetchMock)

        await request('/products', { method: 'POST', body: { name: 'X-Tudo' } })
        const [, init] = fetchMock.mock.calls[0]
        expect(init?.body).toBe('{"name":"X-Tudo"}')
        expect(init?.headers).toMatchObject({
            'Content-Type': 'application/json',
        })
    })
})

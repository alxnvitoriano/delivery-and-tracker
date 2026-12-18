import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, it } from 'node:test'
import type { GeoConfig } from '../src/config/env.js'
import { GeoProviderError, HttpGeoProvider } from '../src/services/GeoProvider.js'

// Um servidor local no lugar de ViaCEP, Photon e OSRM: responde o que o teste
// configurou e guarda o caminho e os cabeçalhos de cada pedido.
interface Received {
    url: URL
    headers: IncomingHttpHeaders
}

let server: Server
let received: Received[]
let reply: { status: number; body: unknown }
let provider: HttpGeoProvider

beforeEach(async () => {
    received = []
    reply = { status: 200, body: {} }
    server = createServer((req, res) => {
        received.push({ url: new URL(req.url ?? '/', 'http://local'), headers: req.headers })
        res.writeHead(reply.status, { 'Content-Type': 'application/json' })
        res.end(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body))
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const config: GeoConfig = { cepUrl: base, searchUrl: base, routeUrl: base, userAgent: 'MucuriFood-teste', timeoutMs: 2000 }
    provider = new HttpGeoProvider(config)
})

afterEach(async () => {
    server.close()
    await once(server, 'close')
})

describe('ViaCEP', () => {
    it('lê cidade, estado, rua e bairro', async () => {
        reply.body = { cep: '39800-001', logradouro: 'Rua Epaminondas Otoni ', bairro: 'Centro', localidade: 'Teófilo Otoni', uf: 'mg' }
        assert.deepEqual(await provider.lookupCep('39800001'), {
            zip: '39800001',
            street: 'Rua Epaminondas Otoni',
            district: 'Centro',
            city: 'Teófilo Otoni',
            state: 'MG',
        })
        assert.equal(received[0]?.url.pathname, '/ws/39800001/json/')
        assert.equal(received[0]?.headers['user-agent'], 'MucuriFood-teste')
    })

    it('CEP inexistente (erro: true ou 400) vira null; 500 vira erro', async () => {
        reply.body = { erro: 'true' }
        assert.equal(await provider.lookupCep('99999999'), null)

        reply = { status: 400, body: '<html>Bad Request</html>' }
        assert.equal(await provider.lookupCep('99999999'), null)

        reply = { status: 500, body: {} }
        await assert.rejects(provider.lookupCep('45930000'), GeoProviderError)
    })
})

describe('Photon', () => {
    const feature = (properties: Record<string, unknown>, coordinates = [-39.5602, -18.0801]) => ({
        geometry: { coordinates },
        properties: { countrycode: 'BR', city: 'Mucuri', state: 'Bahia', ...properties },
    })

    it('busca em volta do ponto e monta as sugestões', async () => {
        reply.body = {
            features: [
                feature({ type: 'street', name: 'Rua Severino Vieira', district: 'Centro', postcode: '45938-000' }),
                // outro trecho da mesma rua: repetido
                feature({ type: 'street', name: 'Rua Severino Vieira', district: 'Centro' }, [-39.561, -18.081]),
                feature({ type: 'house', street: 'Avenida Central', housenumber: '536', locality: 'Centro' }, [-39.5513, -18.0865]),
                // fora do Brasil, sem rua ou estado que não existe: fora
                feature({ type: 'street', name: 'Calle Uno', countrycode: 'AR' }),
                feature({ type: 'city', name: 'Mucuri' }),
                feature({ type: 'street', name: 'Rua X', state: 'Lugar Nenhum' }),
            ],
        }
        const suggestions = await provider.search('Rua Severino', { lat: -18.0865, lng: -39.5513 })

        assert.deepEqual(suggestions, [
            {
                label: 'Rua Severino Vieira, Centro, Mucuri - BA',
                street: 'Rua Severino Vieira',
                number: '',
                district: 'Centro',
                city: 'Mucuri',
                state: 'BA',
                zip: '45938000',
                lat: -18.0801,
                lng: -39.5602,
            },
            {
                label: 'Avenida Central, 536, Centro, Mucuri - BA',
                street: 'Avenida Central',
                number: '536',
                district: 'Centro',
                city: 'Mucuri',
                state: 'BA',
                zip: '',
                lat: -18.0865,
                lng: -39.5513,
            },
        ])

        const params = received[0]?.url.searchParams
        assert.equal(received[0]?.url.pathname, '/api/')
        assert.equal(params?.get('q'), 'Rua Severino')
        assert.equal(params?.get('lat'), '-18.0865')
        assert.equal(params?.get('lon'), '-39.5513')
        const bbox = params?.get('bbox')?.split(',').map(Number) ?? []
        assert.deepEqual(
            bbox.map((value) => Math.round(value * 10) / 10),
            [-40, -18.5, -39.2, -17.7]
        )
    })

    it('sem a loja, busca sem limite de área', async () => {
        reply.body = { features: [] }
        assert.deepEqual(await provider.search('Rua Severino', null), [])
        assert.equal(received[0]?.url.searchParams.has('bbox'), false)
        assert.equal(received[0]?.url.searchParams.has('lat'), false)
    })

    it('fora do ar ou resposta que não é JSON vira erro', async () => {
        reply = { status: 503, body: {} }
        await assert.rejects(provider.search('Rua', null), GeoProviderError)
        reply = { status: 200, body: 'não é json' }
        await assert.rejects(provider.search('Rua', null), GeoProviderError)
    })
})

describe('OSRM', () => {
    it('lê distância, tempo e o caminho em [lat, lng]', async () => {
        reply.body = {
            code: 'Ok',
            routes: [
                {
                    distance: 3655.4,
                    duration: 423.7,
                    geometry: {
                        coordinates: [
                            [-39.5513, -18.0865],
                            [-39.555, -18.0841234567],
                            [-39.5602, -18.0801],
                        ],
                    },
                },
            ],
        }
        const route = await provider.route({ lat: -18.0865, lng: -39.5513 }, { lat: -18.0801, lng: -39.5602 })
        assert.deepEqual(route, {
            distanceMeters: 3655,
            durationSeconds: 424,
            path: [
                [-18.0865, -39.5513],
                [-18.084123, -39.555],
                [-18.0801, -39.5602],
            ],
        })
        assert.equal(received[0]?.url.pathname, '/route/v1/driving/-39.5513,-18.0865;-39.5602,-18.0801')
        assert.equal(received[0]?.url.searchParams.get('geometries'), 'geojson')
    })

    it('caminho longo é afinado, mantendo o começo e o fim', async () => {
        const coordinates = Array.from({ length: 1000 }, (_, i) => [-39.5 - i / 10000, -18 - i / 10000])
        reply.body = { code: 'Ok', routes: [{ distance: 10000, duration: 900, geometry: { coordinates } }] }
        const route = await provider.route({ lat: -18, lng: -39.5 }, { lat: -18.0999, lng: -39.5999 })
        assert.equal(route?.path.length, 400)
        assert.deepEqual(route?.path[0], [-18, -39.5])
        assert.deepEqual(route?.path[399], [-18.0999, -39.5999])
    })

    it('sem caminho por ruas vira null', async () => {
        reply = { status: 400, body: { code: 'NoRoute', message: 'Impossible route' } }
        assert.equal(await provider.route({ lat: -18, lng: -39 }, { lat: 0, lng: 0 }), null)
        reply = { status: 200, body: { code: 'Ok', routes: [] } }
        assert.equal(await provider.route({ lat: -18, lng: -39 }, { lat: -18.1, lng: -39.1 }), null)
    })

    it('servidor parado vira erro', async () => {
        const stopped = new HttpGeoProvider({
            cepUrl: 'http://127.0.0.1:9',
            searchUrl: 'http://127.0.0.1:9',
            routeUrl: 'http://127.0.0.1:9',
            userAgent: 'teste',
            timeoutMs: 1000,
        })
        await assert.rejects(stopped.route({ lat: -18, lng: -39 }, { lat: -18.1, lng: -39.1 }), GeoProviderError)
    })
})

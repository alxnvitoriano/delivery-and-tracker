import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import { MAX_ADDRESSES_PER_USER } from '../src/services/AddressService.js'
import { expectError, expectSuccess, startTestApp, type TestContext } from './support/testApp.js'

let ctx: TestContext
let token: string

beforeEach(async () => {
    ctx = await startTestApp()
    token = (await ctx.loginAs(UserRole.CLIENTE)).accessToken
})

afterEach(async () => {
    await ctx.close()
})

interface AddressBody {
    id: string
    label: string
    address: string
    city: string
    state: string
    zip: string
    isDefault: boolean
    lat: number | null
    lng: number | null
}

interface AddressListBody {
    addresses: AddressBody[]
}

interface AddressSaveBody extends AddressListBody {
    address: AddressBody
}

const casa = {
    label: 'Casa',
    address: 'Rua das Flores, 120, Centro',
    city: 'Mucuri',
    state: 'ba',
    zip: '45930-000',
    lat: -18.0878,
    lng: -39.5525,
}

const createAddress = async (body: Record<string, unknown> = {}, accessToken = token): Promise<AddressSaveBody> => {
    const res = await ctx.request('POST', '/api/addresses', { token: accessToken, body: { ...casa, ...body } })
    return expectSuccess<AddressSaveBody>(res, 201)
}

const defaults = (addresses: AddressBody[]) => addresses.map((address) => [address.label, address.isDefault])

describe('POST /api/addresses', () => {
    it('salva o endereço normalizado e torna padrão o primeiro', async () => {
        const { address, addresses } = await createAddress()

        assert.equal(address.state, 'BA')
        assert.equal(address.zip, '45930000')
        assert.equal(address.isDefault, true)
        assert.equal(address.lat, -18.0878)
        assert.equal(address.lng, -39.5525)
        assert.equal('userId' in address, false)
        assert.deepEqual(
            addresses.map((item) => item.id),
            [address.id]
        )
    })

    it('marcar o novo como padrão desmarca o anterior; sem marcar, o padrão continua', async () => {
        await createAddress()
        const trabalho = await createAddress({ label: 'Trabalho', isDefault: true })
        assert.deepEqual(defaults(trabalho.addresses), [
            ['Trabalho', true],
            ['Casa', false],
        ])

        const mae = await createAddress({ label: 'Mãe' })
        assert.equal(mae.address.isDefault, false)
        assert.deepEqual(defaults(mae.addresses), [
            ['Trabalho', true],
            ['Mãe', false],
            ['Casa', false],
        ])
    })

    it('guarda o ponto confirmado no mapa', async () => {
        const { address } = await createAddress({ lat: -18.0864, lng: -39.5512 })
        assert.equal(address.lat, -18.0864)
        assert.equal(address.lng, -39.5512)
    })

    it('exige o ponto no mapa: sem ele não há destino para a rota', async () => {
        const { lat: _lat, lng: _lng, ...semPonto } = casa
        const error = expectError(
            await ctx.request('POST', '/api/addresses', { token, body: semPonto }),
            400,
            ErrorCode.VALIDATION_ERROR
        )
        assert.equal(error.details?.lat, 'Campo obrigatório.')
        assert.equal(error.details?.lng, 'Campo obrigatório.')

        const nulo = await ctx.request('POST', '/api/addresses', { token, body: { ...casa, lat: null, lng: null } })
        assert.equal(expectError(nulo, 400, ErrorCode.VALIDATION_ERROR).details?.lat, 'Campo obrigatório.')
    })

    it('só aceita endereço na cidade de Mucuri, pelo texto e pelo ponto no mapa', async () => {
        const refuse = async (body: Record<string, unknown>) => {
            const res = await ctx.request('POST', '/api/addresses', { token, body: { ...casa, ...body } })
            return expectError(res, 400, ErrorCode.VALIDATION_ERROR).details
        }
        const message = 'Por enquanto, entregamos só na cidade de Mucuri/BA.'
        assert.deepEqual(await refuse({ city: 'Teixeira de Freitas' }), { city: message })
        assert.deepEqual(await refuse({ state: 'ES' }), { city: message })
        // o texto diz Mucuri, mas o ponto está a mais de 30 km (região de Itabatã)
        assert.match((await refuse({ lat: -18.0, lng: -39.86 }))?.lat ?? '', /fora da área de entrega/)

        // maiúsculas e acento a mais não atrapalham
        const { address } = await createAddress({ city: 'MUCURÍ' })
        assert.equal(address.city, 'MUCURÍ')
    })

    it('recusa dados inválidos, com a mensagem de cada campo', async () => {
        const res = await ctx.request('POST', '/api/addresses', {
            token,
            body: { ...casa, state: 'XX', zip: '1234', lat: -91, userId: 'outro' },
        })
        const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(error.details?.state, 'Estado inválido.')
        assert.match(error.details?.zip ?? '', /CEP inválido/)
        assert.match(error.details?.lat ?? '', /entre -90 e 90/)
        assert.equal(error.details?.userId, 'Campo não permitido.')

        const missing = await ctx.request('POST', '/api/addresses', { token, body: { label: 'Casa' } })
        const missingError = expectError(missing, 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(missingError.details?.address, 'Campo obrigatório.')
        assert.equal(missingError.details?.zip, 'Campo obrigatório.')
    })

    it(`aceita até ${MAX_ADDRESSES_PER_USER} endereços por cliente`, async () => {
        for (let index = 1; index <= MAX_ADDRESSES_PER_USER; index += 1) {
            await createAddress({ label: `Endereço ${index}` })
        }
        const res = await ctx.request('POST', '/api/addresses', { token, body: casa })
        expectError(res, 400, ErrorCode.INVALID_OPERATION)
    })
})

describe('GET /api/addresses', () => {
    it('lista só os do próprio cliente, com o padrão primeiro', async () => {
        await createAddress()
        await createAddress({ label: 'Trabalho' })
        const other = (await ctx.loginAs(UserRole.CLIENTE)).accessToken
        await createAddress({ label: 'Do vizinho' }, other)

        const { addresses } = expectSuccess<AddressListBody>(await ctx.request('GET', '/api/addresses', { token }), 200)
        assert.deepEqual(
            addresses.map((address) => address.label),
            ['Casa', 'Trabalho']
        )
    })

    it('é só para clientes', async () => {
        expectError(await ctx.request('GET', '/api/addresses'), 401, ErrorCode.UNAUTHENTICATED)
        for (const role of [UserRole.ADMIN, UserRole.ENTREGADOR]) {
            const other = (await ctx.loginAs(role)).accessToken
            expectError(await ctx.request('GET', '/api/addresses', { token: other }), 403, ErrorCode.FORBIDDEN)
        }
    })
})

describe('PATCH /api/addresses/:id', () => {
    it('muda só os campos enviados', async () => {
        const { address } = await createAddress()
        const res = await ctx.request('PATCH', `/api/addresses/${address.id}`, {
            token,
            body: { address: 'Rua do Porto, 8, Centro', zip: '45930-001' },
        })
        const updated = expectSuccess<AddressSaveBody>(res, 200).address
        assert.equal(updated.address, 'Rua do Porto, 8, Centro')
        assert.equal(updated.zip, '45930001')
        assert.equal(updated.label, 'Casa')
        assert.equal(updated.isDefault, true)
    })

    it('não deixa levar o endereço para fora da área de entrega', async () => {
        const { address } = await createAddress()
        for (const [body, field] of [
            [{ city: 'Nova Viçosa' }, 'city'],
            [{ lat: -17.89, lng: -39.37 }, 'lat'],
        ] as const) {
            const res = await ctx.request('PATCH', `/api/addresses/${address.id}`, { token, body })
            assert.deepEqual(Object.keys(expectError(res, 400, ErrorCode.VALIDATION_ERROR).details ?? {}), [field])
        }
    })

    it('o ponto muda para outro ponto, mas não pode ser apagado', async () => {
        const { address } = await createAddress()
        const moved = await ctx.request('PATCH', `/api/addresses/${address.id}`, {
            token,
            body: { lat: -18.09, lng: -39.55 },
        })
        assert.equal(expectSuccess<AddressSaveBody>(moved, 200).address.lat, -18.09)

        const cleared = await ctx.request('PATCH', `/api/addresses/${address.id}`, { token, body: { lat: null, lng: null } })
        assert.equal(
            expectError(cleared, 400, ErrorCode.VALIDATION_ERROR).details?.lat,
            'Confirme o ponto do endereço no mapa.'
        )
        const half = await ctx.request('PATCH', `/api/addresses/${address.id}`, { token, body: { lat: -18.09 } })
        assert.equal(
            expectError(half, 400, ErrorCode.VALIDATION_ERROR).details?.lat,
            'Informe latitude e longitude juntas.'
        )
    })

    it('endereço antigo sem ponto: editar exige o ponto, marcar como padrão não', async () => {
        const session = await ctx.loginAs(UserRole.CLIENTE)
        await createAddress({}, session.accessToken)
        const antigo = await ctx.repos.addresses.create(
            session.record.id,
            { label: 'Antigo', address: 'Rua Velha, 10', city: 'Mucuri', state: 'BA', zip: '45930000', lat: null, lng: null },
            { isDefault: false, limit: 10 }
        )
        assert.ok(antigo)

        const refused = await ctx.request('PATCH', `/api/addresses/${antigo.id}`, {
            token: session.accessToken,
            body: { label: 'Casa da praia' },
        })
        assert.equal(
            expectError(refused, 400, ErrorCode.VALIDATION_ERROR).details?.lat,
            'Confirme o ponto do endereço no mapa.'
        )

        const madeDefault = await ctx.request('PATCH', `/api/addresses/${antigo.id}`, {
            token: session.accessToken,
            body: { isDefault: true },
        })
        assert.equal(expectSuccess<AddressSaveBody>(madeDefault, 200).address.isDefault, true)

        const fixed = await ctx.request('PATCH', `/api/addresses/${antigo.id}`, {
            token: session.accessToken,
            body: { label: 'Casa da praia', lat: -18.0864, lng: -39.5512 },
        })
        const saved = expectSuccess<AddressSaveBody>(fixed, 200).address
        assert.deepEqual([saved.label, saved.lat, saved.lng], ['Casa da praia', -18.0864, -39.5512])
    })

    it('troca o padrão, mas não deixa o cliente sem padrão', async () => {
        const casaId = (await createAddress()).address.id
        const trabalhoId = (await createAddress({ label: 'Trabalho' })).address.id

        const refused = await ctx.request('PATCH', `/api/addresses/${casaId}`, { token, body: { isDefault: false } })
        assert.match(expectError(refused, 400, ErrorCode.VALIDATION_ERROR).details?.isDefault ?? '', /marque outro/)

        const res = await ctx.request('PATCH', `/api/addresses/${trabalhoId}`, { token, body: { isDefault: true } })
        assert.deepEqual(defaults(expectSuccess<AddressSaveBody>(res, 200).addresses), [
            ['Trabalho', true],
            ['Casa', false],
        ])
    })

    it('endereço de outro cliente responde como inexistente', async () => {
        const other = (await ctx.loginAs(UserRole.CLIENTE)).accessToken
        const id = (await createAddress({}, other)).address.id

        expectError(
            await ctx.request('PATCH', `/api/addresses/${id}`, { token, body: { label: 'Meu' } }),
            404,
            ErrorCode.NOT_FOUND
        )
        expectError(await ctx.request('DELETE', `/api/addresses/${id}`, { token }), 404, ErrorCode.NOT_FOUND)
        expectError(
            await ctx.request('PATCH', '/api/addresses/abc', { token, body: { label: 'Meu' } }),
            404,
            ErrorCode.NOT_FOUND
        )

        const untouched = expectSuccess<AddressListBody>(
            await ctx.request('GET', '/api/addresses', { token: other }),
            200
        )
        assert.equal(untouched.addresses[0]?.label, 'Casa')
    })
})

describe('DELETE /api/addresses/:id', () => {
    it('apagar o padrão passa o posto ao mais recente', async () => {
        const casaId = (await createAddress()).address.id
        await createAddress({ label: 'Trabalho' })
        await createAddress({ label: 'Mãe' })

        const res = await ctx.request('DELETE', `/api/addresses/${casaId}`, { token })
        assert.deepEqual(defaults(expectSuccess<AddressListBody>(res, 200).addresses), [
            ['Mãe', true],
            ['Trabalho', false],
        ])
    })

    it('apagar o único deixa a lista vazia', async () => {
        const { address } = await createAddress()
        const res = await ctx.request('DELETE', `/api/addresses/${address.id}`, { token })
        assert.deepEqual(expectSuccess<AddressListBody>(res, 200).addresses, [])
    })
})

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
    city: 'Teófilo Otoni',
    state: 'mg',
    zip: '39800-000',
}

const createAddress = async (body: Record<string, unknown> = {}, accessToken = token): Promise<AddressSaveBody> => {
    const res = await ctx.request('POST', '/api/addresses', { token: accessToken, body: { ...casa, ...body } })
    return expectSuccess<AddressSaveBody>(res, 201)
}

const defaults = (addresses: AddressBody[]) => addresses.map((address) => [address.label, address.isDefault])

describe('POST /api/addresses', () => {
    it('salva o endereço normalizado e torna padrão o primeiro', async () => {
        const { address, addresses } = await createAddress()

        assert.equal(address.state, 'MG')
        assert.equal(address.zip, '39800000')
        assert.equal(address.isDefault, true)
        assert.equal(address.lat, null)
        assert.equal(address.lng, null)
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

    it('guarda latitude e longitude quando vêm juntas', async () => {
        const { address } = await createAddress({ lat: -17.857, lng: -41.505 })
        assert.equal(address.lat, -17.857)
        assert.equal(address.lng, -41.505)
    })

    it('recusa dados inválidos, com a mensagem de cada campo', async () => {
        const res = await ctx.request('POST', '/api/addresses', {
            token,
            body: { ...casa, state: 'XX', zip: '1234', lat: -19.8, userId: 'outro' },
        })
        const error = expectError(res, 400, ErrorCode.VALIDATION_ERROR)
        assert.equal(error.details?.state, 'Estado inválido.')
        assert.match(error.details?.zip ?? '', /CEP inválido/)
        assert.equal(error.details?.lat, 'Informe latitude e longitude juntas.')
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
            body: { city: 'Belo Horizonte', zip: '30130010' },
        })
        const updated = expectSuccess<AddressSaveBody>(res, 200).address
        assert.equal(updated.city, 'Belo Horizonte')
        assert.equal(updated.zip, '30130010')
        assert.equal(updated.label, 'Casa')
        assert.equal(updated.isDefault, true)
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

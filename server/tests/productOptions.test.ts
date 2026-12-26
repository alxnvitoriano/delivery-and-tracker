import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { UserRole } from '../src/enums/UserRole.js'
import { ErrorCode } from '../src/errors/AppError.js'
import type { ProductDetails } from '../src/repositories/ProductRepository.js'
import { PRIMARY_STORE_ID } from './support/inMemoryRepositories.js'
import {
    expectError,
    expectSuccess,
    startTestApp,
    type ApiResponse,
    type Session,
    type TestContext,
} from './support/testApp.js'

// Adicionais: a loja monta grupos que valem para os produtos que ela marcar, e o
// cliente escolhe dentro das regras de cada grupo. O preço é sempre refeito aqui.

interface GroupBody {
    id: string
    storeId: string
    name: string
    minChoices: number
    maxChoices: number
    options: { id: string; name: string; price: number; isAvailable: boolean }[]
    productIds: string[]
}

interface ProductBody {
    id: string
    optionGroups: Omit<GroupBody, 'storeId' | 'productIds'>[]
}

interface ItemBody {
    productId: string
    price: number
    quantity: number
    total: number
    options: { groupName: string; name: string; price: number }[]
}

interface QuoteBody {
    quote: { items: (ItemBody & { basePrice: number })[]; subtotal: number; total: number }
}

interface OrderBody {
    id: string
    subtotal: number
    total: number
    items: ItemBody[]
}

let ctx: TestContext
let adminToken: string
let customer: Session
let acai: ProductDetails
let agua: ProductDetails
let tamanho: GroupBody
let complementos: GroupBody

const SIZES = [
    { name: '300 ml', price: 0 },
    { name: '500 ml', price: 5 },
]
const TOPPINGS = [
    { name: 'Granola', price: 2 },
    { name: 'Banana', price: 0 },
    { name: 'Leite em pó', price: 2.5 },
]

const seedProduct = (name: string, priceCents: number) =>
    ctx.repos.products.create({
        storeId: PRIMARY_STORE_ID,
        name,
        description: '',
        priceCents,
        originalPriceCents: null,
        image: 'https://cdn.exemplo.com/produto.jpg',
        unit: 'un',
        isAvailable: true,
        isOrganic: false,
        isActive: true,
        searchText: name.toLowerCase(),
    })

const groupOf = (res: ApiResponse, status = 200) => expectSuccess<{ optionGroup: GroupBody }>(res, status).optionGroup

const createGroup = async (body: Record<string, unknown>) =>
    groupOf(
        await ctx.request('POST', '/api/option-groups', {
            token: adminToken,
            body: { storeId: PRIMARY_STORE_ID, productIds: [acai.id], ...body },
        }),
        201
    )

// o grupo como a API recebe de volta (PUT), com as mudanças
const putGroup = ({ id, storeId: _storeId, ...group }: GroupBody, changes: Record<string, unknown> = {}, token = adminToken) =>
    ctx.request('PUT', `/api/option-groups/${id}`, { token, body: { ...group, ...changes } })

const patchProduct = (id: string, body: unknown) =>
    ctx.request('PATCH', `/api/products/${id}`, { token: adminToken, body })

const getProduct = async (id: string) =>
    expectSuccess<{ product: ProductBody }>(await ctx.request('GET', `/api/products/${id}`), 200).product

const names = (groups: { name: string }[]) => groups.map((group) => group.name)

const optionId = (group: GroupBody, name: string): string => {
    const option = group.options.find((candidate) => candidate.name === name)
    assert.ok(option, `sem a opção ${name}`)
    return option.id
}

const pick = (...choices: [GroupBody, string][]) => choices.map(([group, name]) => optionId(group, name))

const quote = (items: unknown[]) =>
    ctx.request('POST', '/api/orders/quote', { token: customer.accessToken, body: { items } })

beforeEach(async () => {
    ctx = await startTestApp()
    adminToken = (await ctx.loginAs(UserRole.ADMIN)).accessToken
    customer = await ctx.loginAs(UserRole.CLIENTE)
    acai = await seedProduct('Açaí', 1500)
    agua = await seedProduct('Água', 300)
    // criado antes, mas opcional: aparece depois do obrigatório
    complementos = await createGroup({ name: 'Complementos', minChoices: 0, maxChoices: 2, options: TOPPINGS })
    tamanho = await createGroup({ name: 'Tamanho', minChoices: 1, maxChoices: 1, options: SIZES })
})

afterEach(async () => {
    await ctx.close()
})

describe('grupos de adicionais no painel', () => {
    it('o grupo aparece em cada produto marcado, os obrigatórios primeiro e as opções na ordem da loja', async () => {
        const { optionGroups } = await getProduct(acai.id)
        assert.deepEqual(
            optionGroups.map((group) => [group.name, group.minChoices, group.maxChoices]),
            [
                ['Tamanho', 1, 1],
                ['Complementos', 0, 2],
            ]
        )
        assert.deepEqual(
            optionGroups[1]?.options.map((option) => [option.name, option.price, option.isAvailable]),
            [
                ['Granola', 2, true],
                ['Banana', 0, true],
                ['Leite em pó', 2.5, true],
            ]
        )
        assert.deepEqual((await getProduct(agua.id)).optionGroups, [])
        // também nas listas da vitrine
        const list = expectSuccess<{ items: ProductBody[] }>(await ctx.request('GET', '/api/products'), 200)
        const listed = new Map(list.items.map((product) => [product.id, names(product.optionGroups)]))
        assert.deepEqual(listed.get(acai.id), ['Tamanho', 'Complementos'])
        assert.deepEqual(listed.get(agua.id), [])
    })

    it('editar troca o grupo inteiro; opção que continua mantém o id', async () => {
        const [granola, , leite] = complementos.options
        const updated = groupOf(
            await putGroup(complementos, {
                name: 'Extras',
                maxChoices: 3,
                productIds: [acai.id, agua.id],
                options: [{ ...leite, isAvailable: false }, { ...granola, price: 3 }, { name: 'Paçoca', price: 1 }],
            })
        )
        assert.equal(updated.name, 'Extras')
        assert.deepEqual(
            updated.options.map((option) => [option.name, option.price, option.isAvailable]),
            [
                ['Leite em pó', 2.5, false],
                ['Granola', 3, true],
                ['Paçoca', 1, true],
            ]
        )
        assert.equal(updated.options[0]?.id, leite?.id)
        assert.equal(updated.options[1]?.id, granola?.id)
        assert.deepEqual([...updated.productIds].sort(), [acai.id, agua.id].sort())
        assert.deepEqual(names((await getProduct(agua.id)).optionGroups), ['Extras'])
    })

    it('id de opção que não é do grupo, ou repetido, vira um id novo', async () => {
        const foreign = optionId(tamanho, '300 ml')
        const own = optionId(complementos, 'Granola')
        const updated = groupOf(
            await putGroup(complementos, {
                options: [
                    { id: foreign, name: 'Mel', price: 1 },
                    { id: own, name: 'Granola', price: 2 },
                    { id: own, name: 'Granola em dobro', price: 4 },
                ],
            })
        )
        const ids = updated.options.map((option) => option.id)
        assert.ok(!ids.includes(foreign))
        assert.equal(ids[1], own)
        assert.equal(new Set(ids).size, 3)
    })

    it('ligar e desligar uma opção não mexe nas outras', async () => {
        const [granola, banana] = complementos.options
        const toggle = (group: GroupBody, id: string | undefined, isAvailable: unknown) =>
            ctx.request('PATCH', `/api/option-groups/${group.id}/options/${id}`, {
                token: adminToken,
                body: { isAvailable },
            })
        // duas pessoas da loja, cada uma com uma falta
        groupOf(await toggle(complementos, granola?.id, false))
        groupOf(await toggle(complementos, banana?.id, false))
        const { optionGroups } = await getProduct(acai.id)
        assert.deepEqual(
            optionGroups[1]?.options.map((option) => [option.name, option.isAvailable]),
            [
                ['Granola', false],
                ['Banana', false],
                ['Leite em pó', true],
            ]
        )
        assert.equal(groupOf(await toggle(complementos, granola?.id, true)).options[0]?.isAvailable, true)

        // de outro grupo, inexistente ou sem dizer o estado
        expectError(await toggle(tamanho, granola?.id, false), 404, ErrorCode.NOT_FOUND)
        expectError(await toggle(tamanho, 'x', false), 404, ErrorCode.NOT_FOUND)
        expectError(await toggle(complementos, granola?.id, 'não'), 400, ErrorCode.VALIDATION_ERROR)
    })

    it('excluir tira o grupo dos produtos', async () => {
        const path = `/api/option-groups/${complementos.id}`
        expectSuccess(await ctx.request('DELETE', path, { token: adminToken }), 200)
        assert.deepEqual(names((await getProduct(acai.id)).optionGroups), ['Tamanho'])
        expectError(await ctx.request('DELETE', path, { token: adminToken }), 404, ErrorCode.NOT_FOUND)
    })

    it('no produto, dá para marcar os grupos; sem mandar, ficam como estão', async () => {
        const patch = async (id: string, body: unknown) =>
            names(expectSuccess<{ product: ProductBody }>(await patchProduct(id, body), 200).product.optionGroups)

        assert.deepEqual(await patch(acai.id, { price: 16 }), ['Tamanho', 'Complementos'])
        assert.deepEqual(await patch(agua.id, { optionGroupIds: [complementos.id] }), ['Complementos'])
        assert.deepEqual(await patch(acai.id, { optionGroupIds: [] }), [])
        const unknown = await patchProduct(acai.id, { optionGroupIds: [randomUUID()] })
        assert.ok(expectError(unknown, 400, ErrorCode.VALIDATION_ERROR).details?.optionGroupIds)
    })

    it('recusa regras impossíveis e valores inválidos, dizendo onde', async () => {
        const errorsOf = async (changes: Record<string, unknown>) =>
            Object.keys(expectError(await putGroup(complementos, changes), 400, ErrorCode.VALIDATION_ERROR).details ?? {})

        assert.deepEqual(await errorsOf({ minChoices: 3, maxChoices: 2 }), ['minChoices'])
        assert.deepEqual(await errorsOf({ maxChoices: 4 }), ['maxChoices'])
        assert.deepEqual(await errorsOf({ options: [] }), ['options'])
        assert.deepEqual(await errorsOf({ maxChoices: 1, options: [{ name: 'Mel', price: -1 }] }), ['options.0.price'])
        assert.deepEqual(await errorsOf({ maxChoices: 1, options: [{ name: '', price: 1 }] }), ['options.0.name'])
        assert.deepEqual(await errorsOf({ productIds: [acai.id, acai.id] }), ['productIds'])
        assert.deepEqual(await errorsOf({ productIds: ['x'] }), ['productIds.0'])
        assert.deepEqual(await errorsOf({ productIds: [randomUUID()] }), ['productIds'])
    })

    it('cada loja só alcança os próprios grupos e produtos', async () => {
        const other = ctx.repos.store.add({ slug: 'burguer-do-ze', name: 'Burguer do Zé', minOrderCents: 0 })
        const token = (await ctx.loginAs(UserRole.LOJISTA, { storeId: other.id })).accessToken
        const list = (query = '') => ctx.request('GET', `/api/option-groups${query}`, { token })

        expectError(await putGroup(complementos, {}, token), 404, ErrorCode.NOT_FOUND)
        const toggle = await ctx.request(
            'PATCH',
            `/api/option-groups/${complementos.id}/options/${optionId(complementos, 'Granola')}`,
            { token, body: { isAvailable: false } }
        )
        expectError(toggle, 404, ErrorCode.NOT_FOUND)
        expectError(
            await ctx.request('DELETE', `/api/option-groups/${complementos.id}`, { token }),
            404,
            ErrorCode.NOT_FOUND
        )
        expectError(await list(`?storeId=${PRIMARY_STORE_ID}`), 404, ErrorCode.NOT_FOUND)

        const own = { name: 'Molhos', minChoices: 0, maxChoices: 1, options: [{ name: 'Barbecue', price: 0 }] }
        // produto da loja principal não entra no grupo desta loja
        const stolen = await ctx.request('POST', '/api/option-groups', { token, body: { ...own, productIds: [acai.id] } })
        assert.ok(expectError(stolen, 400, ErrorCode.VALIDATION_ERROR).details?.productIds)
        // sem dizer a loja, é a do lojista
        const created = groupOf(await ctx.request('POST', '/api/option-groups', { token, body: own }), 201)
        assert.equal(created.storeId, other.id)
        assert.deepEqual(names(expectSuccess<{ optionGroups: GroupBody[] }>(await list(), 200).optionGroups), ['Molhos'])
        // e o produto da loja principal não usa o grupo desta, nem pelo ADMIN
        const cross = await patchProduct(acai.id, { optionGroupIds: [created.id] })
        assert.ok(expectError(cross, 400, ErrorCode.VALIDATION_ERROR).details?.optionGroupIds)
    })

    it('só quem cuida da loja entra; o ADMIN diz de qual', async () => {
        const list = (token?: string) => ctx.request('GET', '/api/option-groups', { token })
        expectError(await list(), 401, ErrorCode.UNAUTHENTICATED)
        expectError(await list(customer.accessToken), 403, ErrorCode.FORBIDDEN)
        assert.ok(expectError(await list(adminToken), 400, ErrorCode.VALIDATION_ERROR).details?.storeId)
    })
})

describe('cotação com adicionais', () => {
    it('soma as opções ao preço de cada unidade e aceita o mesmo produto com escolhas diferentes', async () => {
        const res = await quote([
            {
                productId: acai.id,
                quantity: 2,
                // fora de ordem: a resposta segue a ordem do produto
                optionIds: pick([complementos, 'Leite em pó'], [tamanho, '500 ml'], [complementos, 'Granola']),
            },
            { productId: acai.id, quantity: 1, optionIds: pick([tamanho, '300 ml']) },
            { productId: agua.id, quantity: 1 },
        ])
        const { items, subtotal } = expectSuccess<QuoteBody>(res, 200).quote
        assert.deepEqual(
            items.map((item) => [item.basePrice, item.price, item.quantity, item.total]),
            [
                [15, 24.5, 2, 49],
                [15, 15, 1, 15],
                [3, 3, 1, 3],
            ]
        )
        assert.deepEqual(
            items[0]?.options.map((option) => [option.groupName, option.name, option.price]),
            [
                ['Tamanho', '500 ml', 5],
                ['Complementos', 'Granola', 2],
                ['Complementos', 'Leite em pó', 2.5],
            ]
        )
        assert.deepEqual(items[2]?.options, [])
        assert.equal(subtotal, 67)
    })

    it('escolha que não vale vira 409, com o motivo no item certo', async () => {
        const problemOf = async (...optionIds: string[]) => {
            const res = await quote([{ productId: acai.id, quantity: 1, optionIds }])
            const { details = {} } = expectError(res, 409, ErrorCode.ITEMS_UNAVAILABLE)
            const key = optionIds.length === 0 ? acai.id : `${acai.id}:${[...optionIds].sort().join(',')}`
            assert.deepEqual(Object.keys(details), [key])
            return details[key]
        }
        const small = optionId(tamanho, '300 ml')
        const granola = optionId(complementos, 'Granola')

        assert.equal(await problemOf(), 'Tamanho: escolha 1.')
        const all = complementos.options.map((option) => option.id)
        assert.equal(await problemOf(small, ...all), 'Complementos: escolha no máximo 2.')
        assert.equal(await problemOf(small, randomUUID()), 'Os adicionais deste produto mudaram. Escolha de novo.')

        // acabou a granola: uma mudança no grupo vale para todos os produtos dele
        const options = complementos.options.map((option) => ({ ...option, isAvailable: option.id !== granola }))
        groupOf(await putGroup(complementos, { options }))
        assert.equal(await problemOf(small, granola), 'Granola está em falta.')
    })

    it('o mesmo produto com as mesmas opções não pode vir duas vezes', async () => {
        const optionIds = pick([tamanho, '500 ml'], [complementos, 'Banana'])
        const twice = await quote([
            { productId: acai.id, quantity: 1, optionIds },
            { productId: acai.id, quantity: 1, optionIds: [...optionIds].reverse() },
        ])
        assert.ok(expectError(twice, 400, ErrorCode.VALIDATION_ERROR).details?.items)
        const repeated = await quote([{ productId: acai.id, quantity: 1, optionIds: [optionIds[0], optionIds[0]] }])
        assert.ok(expectError(repeated, 400, ErrorCode.VALIDATION_ERROR).details?.['items.0.optionIds'])
    })
})

describe('pedido com adicionais', () => {
    let addressId: string

    beforeEach(async () => {
        const res = await ctx.request('POST', '/api/addresses', {
            token: customer.accessToken,
            body: {
                label: 'Casa',
                address: 'Rua das Flores, 120, Centro',
                city: 'Mucuri',
                state: 'BA',
                zip: '45930-000',
                lat: -18.0865,
                lng: -39.5509,
            },
        })
        addressId = expectSuccess<{ address: { id: string } }>(res, 201).address.id
    })

    // dois açaís com as mesmas opções
    const order = (optionIds: string[], body: Record<string, unknown> = {}) =>
        ctx.request('POST', '/api/orders', {
            token: customer.accessToken,
            body: { items: [{ productId: acai.id, quantity: 2, optionIds }], addressId, paymentMethod: 'CASH', ...body },
        })

    it('guarda a cópia das opções, que não muda quando a loja edita ou exclui o grupo', async () => {
        const optionIds = pick([tamanho, '500 ml'], [complementos, 'Granola'])
        const placed = expectSuccess<{ order: OrderBody }>(await order(optionIds), 201).order
        // (15 + 5 + 2) × 2, mais a entrega e a taxa
        assert.equal(placed.subtotal, 44)
        assert.equal(placed.total, 49.98)

        groupOf(await putGroup(tamanho, { options: [{ name: 'Único', price: 0 }] }))
        expectSuccess(await ctx.request('DELETE', `/api/option-groups/${complementos.id}`, { token: adminToken }), 200)

        // a loja continua vendo o que preparar
        const res = await ctx.request('GET', `/api/orders/${placed.id}`, { token: adminToken })
        const [item] = expectSuccess<{ order: OrderBody }>(res, 200).order.items
        assert.deepEqual(item?.options, [
            { groupName: 'Tamanho', name: '500 ml', price: 5 },
            { groupName: 'Complementos', name: 'Granola', price: 2 },
        ])
        assert.equal(item?.price, 22)
        assert.equal(item?.total, 44)
    })

    it('o e-mail do pedido leva os adicionais', async () => {
        expectSuccess(await order(pick([tamanho, '300 ml'], [complementos, 'Granola'], [complementos, 'Banana'])), 201)
        const [mail] = ctx.mail.ordersOf('received')
        assert.deepEqual(mail?.order.items[0]?.options, ['Tamanho: 300 ml', 'Complementos: Granola, Banana'])
    })

    it('opção que muda de preço ou acaba entre a cotação e a gravação não deixa o pedido passar', async () => {
        const optionIds = pick([tamanho, '500 ml'])
        const editSizes = (changes: Record<string, unknown>) => async () => {
            groupOf(await putGroup(tamanho, { options: tamanho.options.map((option) => ({ ...option, ...changes })) }))
        }
        ctx.repos.orders.beforeNextCreate(editSizes({ price: 6 }))
        expectError(await order(optionIds), 409, ErrorCode.PRICE_CHANGED)

        ctx.repos.orders.beforeNextCreate(editSizes({ isAvailable: false }))
        expectError(await order(optionIds), 409, ErrorCode.ITEMS_UNAVAILABLE)
    })

    it('o total revisto pelo cliente inclui os adicionais', async () => {
        const optionIds = pick([tamanho, '500 ml'])
        // 30 + 4,99 + 0,99: sem os adicionais
        expectError(await order(optionIds, { expectedTotal: 35.98 }), 409, ErrorCode.PRICE_CHANGED)
        expectSuccess(await order(optionIds, { expectedTotal: 45.98 }), 201)
    })
})

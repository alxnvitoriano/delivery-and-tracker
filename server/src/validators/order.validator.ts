import { ORDER_STATUSES, PAYMENT_METHODS, PaymentMethod, type OrderStatus } from '../enums/OrderStatus.js'
import { Errors } from '../errors/AppError.js'
import { cartLineKey } from '../utils/productOptions.js'
import { REVENUE_GROUPINGS, type RevenueGrouping } from '../utils/revenuePeriods.js'
import { InputReader, type MoneyRange, type StringRule } from './InputReader.js'
import { ID_RULE, LATITUDE_RANGE, LONGITUDE_RANGE, UUID_PATTERN } from './rules.js'

export const ORDER_NOT_FOUND_MESSAGE = 'Pedido não encontrado.'

// por pedido: até 30 itens diferentes, até 99 unidades de cada
const CART_SIZE = { min: 1, max: 30 }
const QUANTITY_RANGE = { min: 1, max: 99 }
// adicionais escolhidos em um item
const MAX_ITEM_OPTIONS = 60
// "troco para": até R$ 1.000
const CHANGE_FOR_RANGE: MoneyRange = { minCents: 1, maxCents: 100_000 }
const TOTAL_RANGE: MoneyRange = { minCents: 1, maxCents: 100_000_000 }
const REASON_RULE: StringRule = { min: 3, max: 300, collapseSpaces: true }
const DELIVERY_CODE_RULE: StringRule = { max: 6, pattern: /^\d{6}$/, patternMessage: 'O código tem 6 dígitos.' }
// cartão online: só o token do MercadoPago.js chega aqui, nunca o número do cartão
const CARD_TOKEN_RULE: StringRule = { max: 64, pattern: /^[A-Za-z0-9]{20,64}$/, patternMessage: 'Token do cartão inválido.' }
const CARD_BRAND_RULE: StringRule = { max: 30, pattern: /^[a-z][a-z_]{1,29}$/, patternMessage: 'Bandeira do cartão inválida.' }
const INSTALLMENTS_RANGE = { min: 1, max: 12 }
const PAYER_EMAIL_RULE: StringRule = { max: 254, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, patternMessage: 'E-mail inválido.' }
const DOCUMENT_RULE: StringRule = { max: 14, pattern: /^(\d{11}|\d{14})$/, patternMessage: 'CPF com 11 dígitos ou CNPJ com 14.' }
const DOCUMENT_TYPES = ['CPF', 'CNPJ'] as const
const MONTH_RULE: StringRule = { max: 7, pattern: /^20\d{2}-(0[1-9]|1[0-2])$/, patternMessage: 'Use o mês no formato AAAA-MM.' }
const PAGE_RANGE = { min: 1, max: 10_000 }
const LIMIT_RANGE = { min: 1, max: 50 }

export interface CartItemInput {
    productId: string
    quantity: number
    // adicionais escolhidos, sem repetição; vazio quando não há
    optionIds: string[]
}

// Dados que o Card Payment Brick devolve no navegador
export interface CardPaymentInput {
    token: string
    // bandeira (visa, master, amex...)
    paymentMethodId: string
    installments: number
    // e-mail digitado no formulário do cartão; sem ele, vale o da conta
    payerEmail: string | null
    identification: { type: 'CPF' | 'CNPJ'; number: string } | null
}

export interface CreateOrderInput {
    items: CartItemInput[]
    addressId: string
    paymentMethod: PaymentMethod
    // só em dinheiro; null quando não precisa de troco
    changeForCents: number | null
    // total que o cliente viu na revisão; se vier e não bater, o pedido é recusado
    expectedTotalCents?: number
    // só no cartão online
    card: CardPaymentInput | null
}

export interface OrderListQuery {
    // pedidos de uma loja
    storeId?: string
    status?: OrderStatus
    page: number
    limit: number
}

export interface RevenueQuery {
    // faturamento de uma loja
    storeId?: string
    groupBy: RevenueGrouping
}

export interface DeliveryListQuery {
    // true: em andamento; false: entregues e cancelados; ausente: todos
    active?: boolean
    page: number
    limit: number
}

export const validateOrderId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound(ORDER_NOT_FOUND_MESSAGE)
    return id
}

// POST /api/orders/quote
export const validateQuote = (body: unknown): CartItemInput[] => {
    const reader = new InputReader(body, ['items'])
    const items = readCart(reader)
    reader.finish()
    return items
}

// POST /api/orders. Preço nunca vem do cliente: o server usa o do catálogo.
export const validateCreateOrder = (body: unknown): CreateOrderInput => {
    const reader = new InputReader(body, ['items', 'addressId', 'paymentMethod', 'changeFor', 'expectedTotal', 'card'])
    const paymentMethod = reader.requiredOneOf('paymentMethod', PAYMENT_METHODS)
    const changeForCents = reader.nullableMoney('changeFor', CHANGE_FOR_RANGE) ?? null
    if (changeForCents !== null && paymentMethod !== PaymentMethod.CASH) {
        reader.invalid('changeFor', 'Troco só vale para pagamento em dinheiro.')
    }
    const card = readCard(reader) ?? null
    if (paymentMethod === PaymentMethod.CARD_ONLINE && card === null) {
        reader.invalid('card', 'Informe os dados do cartão.')
    } else if (paymentMethod !== PaymentMethod.CARD_ONLINE && card !== null) {
        reader.invalid('card', 'Dados de cartão só valem para o cartão de crédito online.')
    }
    const input: CreateOrderInput = {
        items: readCart(reader),
        addressId: reader.requiredString('addressId', ID_RULE),
        paymentMethod,
        changeForCents,
        expectedTotalCents: reader.optionalMoney('expectedTotal', TOTAL_RANGE),
        card,
    }
    reader.finish()
    return input
}

// GET /api/orders e /api/orders/mine ?storeId=&status=&page=&limit=
export const validateOrderListQuery = (query: unknown): OrderListQuery => {
    const reader = new InputReader(query, ['storeId', 'status', 'page', 'limit'])
    const input: OrderListQuery = {
        storeId: reader.optionalString('storeId', ID_RULE),
        status: reader.optionalOneOf('status', ORDER_STATUSES),
        page: reader.optionalIntegerString('page', PAGE_RANGE) ?? 1,
        limit: reader.optionalIntegerString('limit', LIMIT_RANGE) ?? 20,
    }
    reader.finish()
    return input
}

// GET /api/orders/revenue ?storeId=&groupBy=day|week|month
export const validateRevenueQuery = (query: unknown): RevenueQuery => {
    const reader = new InputReader(query, ['storeId', 'groupBy'])
    const input: RevenueQuery = {
        storeId: reader.optionalString('storeId', ID_RULE),
        groupBy: reader.optionalOneOf('groupBy', REVENUE_GROUPINGS) ?? 'day',
    }
    reader.finish()
    return input
}

// GET /api/orders/fees ?month=AAAA-MM
export const validateFeesQuery = (query: unknown): { month: string } => {
    const reader = new InputReader(query, ['month'])
    const input = { month: reader.requiredString('month', MONTH_RULE) }
    reader.finish()
    return input
}

// GET /api/orders/deliveries ?active=&page=&limit=
export const validateDeliveryListQuery = (query: unknown): DeliveryListQuery => {
    const reader = new InputReader(query, ['active', 'page', 'limit'])
    const input: DeliveryListQuery = {
        active: reader.optionalBooleanString('active'),
        page: reader.optionalIntegerString('page', PAGE_RANGE) ?? 1,
        limit: reader.optionalIntegerString('limit', LIMIT_RANGE) ?? 20,
    }
    reader.finish()
    return input
}

// POST /api/orders/:id/assign: partnerId é o id do usuário ENTREGADOR
export const validateAssign = (body: unknown): { partnerId: string } => {
    const reader = new InputReader(body, ['partnerId'])
    const input = { partnerId: reader.requiredString('partnerId', ID_RULE) }
    reader.finish()
    return input
}

// POST /api/orders/:id/cancel: o motivo é opcional para o cliente e
// obrigatório para a loja (conferido no OrderService)
export const validateCancel = (body: unknown): { reason: string } => {
    const reader = new InputReader(body ?? {}, ['reason'])
    const input = { reason: reader.optionalString('reason', REASON_RULE) ?? '' }
    reader.finish()
    return input
}

// POST /api/orders/:id/release: o entregador explica por que devolve o pedido
export const validateRelease = (body: unknown): { reason: string } => {
    const reader = new InputReader(body, ['reason'])
    const input = { reason: reader.requiredString('reason', REASON_RULE) }
    reader.finish()
    return input
}

// POST /api/orders/:id/deliver
export const validateDeliver = (body: unknown): { code: string } => {
    const reader = new InputReader(body, ['code'])
    const input = { code: reader.requiredString('code', DELIVERY_CODE_RULE) }
    reader.finish()
    return input
}

export interface GeoPoint {
    lat: number
    lng: number
}

// PUT /api/orders/deliveries/location: posição atual do entregador, em graus
export const validateLocation = (body: unknown): GeoPoint => {
    const reader = new InputReader(body, ['lat', 'lng'])
    const input = { lat: reader.requiredNumber('lat', LATITUDE_RANGE), lng: reader.requiredNumber('lng', LONGITUDE_RANGE) }
    reader.finish()
    return input
}

const CARD_FIELDS = ['token', 'paymentMethodId', 'installments', 'payerEmail', 'identificationType', 'identificationNumber']

function readCard(reader: InputReader): CardPaymentInput | undefined {
    return reader.optionalObject('card', CARD_FIELDS, (card) => {
        const type = card.optionalOneOf('identificationType', DOCUMENT_TYPES)
        const number = card.optionalString('identificationNumber', DOCUMENT_RULE)
        if ((type === undefined) !== (number === undefined)) {
            card.invalid('identificationNumber', 'Informe o tipo e o número do documento juntos.')
        } else if (type && number && number.length !== (type === 'CPF' ? 11 : 14)) {
            card.invalid('identificationNumber', type === 'CPF' ? 'O CPF tem 11 dígitos.' : 'O CNPJ tem 14 dígitos.')
        }
        return {
            token: card.requiredString('token', CARD_TOKEN_RULE),
            paymentMethodId: card.requiredString('paymentMethodId', CARD_BRAND_RULE),
            installments: card.requiredInteger('installments', INSTALLMENTS_RANGE),
            payerEmail: card.optionalString('payerEmail', PAYER_EMAIL_RULE)?.toLowerCase() ?? null,
            identification: type && number ? { type, number } : null,
        }
    })
}

// Itens do carrinho: produto, quantidade e adicionais. O mesmo produto pode vir
// mais de uma vez, desde que com adicionais diferentes.
function readCart(reader: InputReader): CartItemInput[] {
    const items = reader.requiredList('items', CART_SIZE, ['productId', 'quantity', 'optionIds'], (item) => ({
        productId: item.requiredString('productId', ID_RULE),
        quantity: item.requiredInteger('quantity', QUANTITY_RANGE),
        optionIds: item.optionalStringList('optionIds', MAX_ITEM_OPTIONS, ID_RULE) ?? [],
    }))
    const keys = items.filter((item) => item.productId !== '').map((item) => cartLineKey(item.productId, item.optionIds))
    if (new Set(keys).size !== keys.length) reader.invalid('items', 'O mesmo produto aparece mais de uma vez.')
    return items
}

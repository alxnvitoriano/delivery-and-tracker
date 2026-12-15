import { ORDER_STATUSES, PAYMENT_METHODS, PaymentMethod, type OrderStatus } from '../enums/OrderStatus.js'
import { Errors } from '../errors/AppError.js'
import { InputReader, type MoneyRange, type StringRule } from './InputReader.js'
import { ID_RULE, LATITUDE_RANGE, LONGITUDE_RANGE, UUID_PATTERN } from './rules.js'

export const ORDER_NOT_FOUND_MESSAGE = 'Pedido não encontrado.'

// por pedido: até 30 produtos diferentes, até 99 unidades de cada
const CART_SIZE = { min: 1, max: 30 }
const QUANTITY_RANGE = { min: 1, max: 99 }
// "troco para": até R$ 1.000
const CHANGE_FOR_RANGE: MoneyRange = { minCents: 1, maxCents: 100_000 }
const TOTAL_RANGE: MoneyRange = { minCents: 1, maxCents: 100_000_000 }
const REASON_RULE: StringRule = { min: 3, max: 300, collapseSpaces: true }
const DELIVERY_CODE_RULE: StringRule = { max: 6, pattern: /^\d{6}$/, patternMessage: 'O código tem 6 dígitos.' }
const PAGE_RANGE = { min: 1, max: 10_000 }
const LIMIT_RANGE = { min: 1, max: 50 }

export interface CartItemInput {
    productId: string
    quantity: number
}

export interface CreateOrderInput {
    items: CartItemInput[]
    addressId: string
    paymentMethod: PaymentMethod
    // só em dinheiro; null quando não precisa de troco
    changeForCents: number | null
    // total que o cliente viu na revisão; se vier e não bater, o pedido é recusado
    expectedTotalCents?: number
}

export interface OrderListQuery {
    status?: OrderStatus
    page: number
    limit: number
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
    const reader = new InputReader(body, ['items', 'addressId', 'paymentMethod', 'changeFor', 'expectedTotal'])
    const paymentMethod = reader.requiredOneOf('paymentMethod', PAYMENT_METHODS)
    const changeForCents = reader.nullableMoney('changeFor', CHANGE_FOR_RANGE) ?? null
    if (changeForCents !== null && paymentMethod !== PaymentMethod.CASH) {
        reader.invalid('changeFor', 'Troco só vale para pagamento em dinheiro.')
    }
    const input: CreateOrderInput = {
        items: readCart(reader),
        addressId: reader.requiredString('addressId', ID_RULE),
        paymentMethod,
        changeForCents,
        expectedTotalCents: reader.optionalMoney('expectedTotal', TOTAL_RANGE),
    }
    reader.finish()
    return input
}

// GET /api/orders e /api/orders/mine ?status=&page=&limit=
export const validateOrderListQuery = (query: unknown): OrderListQuery => {
    const reader = new InputReader(query, ['status', 'page', 'limit'])
    const input: OrderListQuery = {
        status: reader.optionalOneOf('status', ORDER_STATUSES),
        page: reader.optionalIntegerString('page', PAGE_RANGE) ?? 1,
        limit: reader.optionalIntegerString('limit', LIMIT_RANGE) ?? 20,
    }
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

// Itens do carrinho: produto e quantidade, sem produto repetido
function readCart(reader: InputReader): CartItemInput[] {
    const items = reader.requiredList('items', CART_SIZE, ['productId', 'quantity'], (item) => ({
        productId: item.requiredString('productId', ID_RULE),
        quantity: item.requiredInteger('quantity', QUANTITY_RANGE),
    }))
    const ids = items.map((item) => item.productId).filter((id) => id !== '')
    if (new Set(ids).size !== ids.length) reader.invalid('items', 'O mesmo produto aparece mais de uma vez.')
    return items
}

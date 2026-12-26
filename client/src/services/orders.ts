import type {
    FeeReport,
    GeoPoint,
    Order,
    OrderStatus,
    Paginated,
    PaymentMethod,
    Quote,
    Revenue,
    RevenueGrouping,
} from '../types'
import { request } from './api'

// Pedidos: /api/orders. O cliente cota e faz o pedido; a loja (ADMIN) confirma,
// atribui o entregador e cancela; o entregador embala, sai e entrega com o
// código que só o cliente vê. Os preços vêm sempre do catálogo, nunca do front.

export interface CartLine {
    productId: string
    // adicionais escolhidos; ausente quando não há
    optionIds?: string[]
    quantity: number
}

// o que o formulário de cartão do Mercado Pago devolve: o número do cartão
// nunca passa por aqui, só o token
export interface CardPaymentInput {
    token: string
    paymentMethodId: string
    installments: number
    payerEmail?: string
    identificationType?: string
    identificationNumber?: string
}

export interface NewOrderInput {
    items: CartLine[]
    addressId: string
    paymentMethod: PaymentMethod
    // "troco para", só em dinheiro; null sem troco
    changeFor: number | null
    // total visto na revisão: se mudou, a API recusa com PRICE_CHANGED
    expectedTotal: number
    // só no cartão de crédito online
    card?: CardPaymentInput
}

export interface OrderListQuery {
    // painel: os pedidos de uma loja (o lojista só pode pedir a dele)
    storeId?: string
    status?: OrderStatus
    page?: number
    limit?: number
}

export interface DeliveryListQuery {
    // true: em andamento; false: entregues e cancelados
    active?: boolean
    page?: number
    limit?: number
}

const orderPath = (id: string, action?: string) =>
    `/orders/${encodeURIComponent(id)}${action ? `/${action}` : ''}`

const unwrap = async (response: Promise<{ order: Order }>) =>
    (await response).order

// ---- cliente ----

// preços atuais do catálogo; itens que mudaram dão 409 ITEMS_UNAVAILABLE,
// com a explicação de cada item em details (a chave é a de cartLineKey)
export const quoteOrder = async (items: CartLine[], signal?: AbortSignal) => {
    const data = await request<{ quote: Quote }>('/orders/quote', {
        method: 'POST',
        body: { items },
        signal,
    })
    return data.quote
}

export const createOrder = (input: NewOrderInput) =>
    unwrap(request('/orders', { method: 'POST', body: input }))

export const listMyOrders = (query: OrderListQuery, signal?: AbortSignal) =>
    request<Paginated<Order>>('/orders/mine', { query: { ...query }, signal })

// o cliente cancela até a loja passar o pedido a um entregador; a loja
// cancela até a entrega, e precisa do motivo
export const cancelOrder = (id: string, reason = '') =>
    unwrap(
        request(orderPath(id, 'cancel'), {
            method: 'POST',
            body: reason.trim() ? { reason: reason.trim() } : {},
        })
    )

// ---- todos: o cliente dono, o entregador do pedido ou a loja ----

export const getOrder = (id: string, signal?: AbortSignal) =>
    unwrap(request(orderPath(id), { signal }))

// ---- loja (ADMIN) ----

export const listOrders = (query: OrderListQuery, signal?: AbortSignal) =>
    request<Paginated<Order>>('/orders', { query: { ...query }, signal })

// faturamento de uma loja por dia, semana ou mês
export const getRevenue = (
    query: { storeId: string; groupBy: RevenueGrouping },
    signal?: AbortSignal
) => request<Revenue>('/orders/revenue', { query, signal })

// ADMIN: o que cada loja deve de taxa num mês (AAAA-MM)
export const getFeeReport = (month: string, signal?: AbortSignal) =>
    request<FeeReport>('/orders/fees', { query: { month }, signal })

export const confirmOrder = (id: string) =>
    unwrap(request(orderPath(id, 'confirm'), { method: 'POST' }))

// partnerId é o id do usuário entregador, que precisa estar disponível
export const assignOrder = (id: string, partnerId: string) =>
    unwrap(
        request(orderPath(id, 'assign'), {
            method: 'POST',
            body: { partnerId },
        })
    )

// estorno de um pedido pago online que falhou ao cancelar
export const retryRefund = (id: string) =>
    unwrap(request(orderPath(id, 'refund'), { method: 'POST' }))

// ---- entregador ----

export const listDeliveries = (
    query: DeliveryListQuery,
    signal?: AbortSignal
) =>
    request<Paginated<Order>>('/orders/deliveries', {
        query: { ...query },
        signal,
    })

export const packOrder = (id: string) =>
    unwrap(request(orderPath(id, 'pack'), { method: 'POST' }))

export const dispatchOrder = (id: string) =>
    unwrap(request(orderPath(id, 'dispatch'), { method: 'POST' }))

// 5 códigos errados seguidos bloqueiam por 15 minutos (429)
export const deliverOrder = (id: string, code: string) =>
    unwrap(
        request(orderPath(id, 'deliver'), { method: 'POST', body: { code } })
    )

// devolve o pedido à loja, que escolhe outro entregador
export const releaseOrder = (id: string, reason: string) =>
    unwrap(
        request(orderPath(id, 'release'), {
            method: 'POST',
            body: { reason: reason.trim() },
        })
    )

// Posição atual do entregador, gravada nos pedidos que estão saindo para
// entrega com ele. Devolve quantos receberam: 0 = nenhum em rota.
export const shareMyLocation = async (point: GeoPoint) =>
    (
        await request<{ updated: number }>('/orders/deliveries/location', {
            method: 'PUT',
            body: point,
        })
    ).updated

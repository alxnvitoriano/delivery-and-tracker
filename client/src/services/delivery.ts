import type { Order } from '../types'
import { dummyDashboardOrdersData } from '../assets/assets'

// Ponto único de acesso às entregas do entregador.
// O login e a sessão já usam a API (AuthContext). Os pedidos ainda não têm
// backend: as funções abaixo usam os dados de exemplo de assets.ts. Para ligar
// à API, troque o corpo de cada função pela chamada HTTP; as páginas não mudam.

export const DELIVERY_STATUS = {
    assigned: 'Atribuido ao entregador',
    packed: 'Embalado',
    outForDelivery: 'Saiu para entrega',
    delivered: 'Entregue',
    cancelled: 'Cancelado',
} as const

export type DeliveryTab = 'active' | 'completed'

export const isFinished = (status: string) =>
    status === DELIVERY_STATUS.delivered || status === DELIVERY_STATUS.cancelled

// TODO(api): GET /delivery/orders?tab=active|completed
export const fetchDeliveryOrders = async (tab: DeliveryTab) => {
    const orders = dummyDashboardOrdersData as unknown as Order[]
    return orders.filter((order) =>
        tab === 'completed'
            ? isFinished(order.status)
            : !isFinished(order.status)
    )
}

// TODO(api): PATCH /delivery/orders/:id/status
export const updateDeliveryStatus = async (orderId: string, status: string) => {
    return { orderId, status }
}

// TODO(api): POST /delivery/orders/:id/complete com o OTP do cliente
export const completeDelivery = async (orderId: string, otp: string) => {
    return { orderId, otp, status: DELIVERY_STATUS.delivered }
}

// TODO(api): POST /delivery/orders/:id/cancel
export const cancelDelivery = async (orderId: string, reason: string) => {
    return { orderId, reason, status: DELIVERY_STATUS.cancelled }
}

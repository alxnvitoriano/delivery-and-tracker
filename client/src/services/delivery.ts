import type { DeliveryPartner, Order } from '../types'
import {
    dummyDashboardOrdersData,
    dummyDeliveryPartnerData,
} from '../assets/assets'

// Ponto único de acesso aos dados do entregador.
// Ainda não existe backend: as funções abaixo usam os dados de exemplo de
// assets.ts e guardam a sessão no localStorage. Para ligar à API, troque o
// corpo de cada função pela chamada HTTP correspondente; as páginas não mudam.

export const DELIVERY_STATUS = {
    assigned: 'Atribuido ao entregador',
    packed: 'Embalado',
    outForDelivery: 'Saiu para entrega',
    delivered: 'Entregue',
    cancelled: 'Cancelado',
} as const

export type DeliveryTab = 'active' | 'completed'

const SESSION_KEY = 'mucurifood:delivery-partner'

const partners = dummyDeliveryPartnerData as DeliveryPartner[]

export const isFinished = (status: string) =>
    status === DELIVERY_STATUS.delivered || status === DELIVERY_STATUS.cancelled

export const getDeliveryPartner = (): DeliveryPartner | null => {
    const id = localStorage.getItem(SESSION_KEY)
    return partners.find((partner) => partner._id === id) ?? null
}

// TODO(api): POST /delivery/login. Hoje só confere se o e-mail existe nos
// dados de exemplo; a senha não é verificada.
export const loginDeliveryPartner = async (
    email: string,
    _password: string
): Promise<DeliveryPartner> => {
    const partner = partners.find(
        (p) => p.email.toLowerCase() === email.trim().toLowerCase()
    )
    if (!partner || !partner.isActive) {
        throw new Error('E-mail ou senha inválidos')
    }
    localStorage.setItem(SESSION_KEY, partner._id)
    return partner
}

export const logoutDeliveryPartner = () => {
    localStorage.removeItem(SESSION_KEY)
}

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

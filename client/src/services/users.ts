import type { Paginated, User, VehicleType } from '../types'
import { request } from './api'

// Gestão de usuários: rotas de /api/users que só um ADMIN pode chamar.

export interface NewDeliveryPartnerInput {
    name: string
    email: string
    password: string
    phone: string
    vehicleType: VehicleType
}

// limite máximo da API por página
const PAGE_LIMIT = 100

export const listDeliveryPartners = (signal?: AbortSignal) =>
    request<Paginated<User>>('/users', {
        query: { role: 'ENTREGADOR', limit: PAGE_LIMIT },
        signal,
    })

export const createDeliveryPartner = async (input: NewDeliveryPartnerInput) => {
    const data = await request<{ user: User }>('/users/delivery-partners', {
        method: 'POST',
        body: input,
    })
    return data.user
}

export const setUserActive = async (id: string, isActive: boolean) => {
    const data = await request<{ user: User }>(`/users/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: { isActive },
    })
    return data.user
}

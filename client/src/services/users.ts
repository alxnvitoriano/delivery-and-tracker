import type { Paginated, User, UserRole, VehicleType } from '../types'
import { request } from './api'

// Gestão de usuários: rotas de /api/users que só um ADMIN pode chamar,
// mais a disponibilidade, que o próprio entregador liga e desliga.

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

// quantos usuários têm o papel (limit 1: só o total importa)
export const countUsers = async (role: UserRole, signal?: AbortSignal) => {
    const page = await request<Paginated<User>>('/users', {
        query: { role, limit: 1 },
        signal,
    })
    return page.total
}

// entregador: só quem está disponível pode receber pedidos da loja
export const setMyAvailability = async (isAvailable: boolean) => {
    const data = await request<{ user: User }>('/users/me/availability', {
        method: 'PATCH',
        body: { isAvailable },
    })
    return data.user
}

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

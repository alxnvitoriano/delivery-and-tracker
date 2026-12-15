import type { Address, AddressInput } from '../types'
import { request } from './api'

// Endereços salvos do cliente: /api/addresses (só CLIENTE).
// Toda escrita devolve a lista inteira, porque trocar o padrão mexe nos outros.

export interface AddressChange {
    address: Address
    addresses: Address[]
}

// limite da API por cliente
export const MAX_ADDRESSES = 10

export const listAddresses = async (signal?: AbortSignal) => {
    const data = await request<{ addresses: Address[] }>('/addresses', {
        signal,
    })
    return data.addresses
}

export const createAddress = (input: AddressInput) =>
    request<AddressChange>('/addresses', { method: 'POST', body: input })

// isDefault: false no padrão atual é recusado: para trocar, marque outro
export const updateAddress = (id: string, changes: Partial<AddressInput>) =>
    request<AddressChange>(`/addresses/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: changes,
    })

// apagar o padrão promove o mais recente dos que sobram
export const deleteAddress = async (id: string) => {
    const data = await request<{ addresses: Address[] }>(
        `/addresses/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
    )
    return data.addresses
}

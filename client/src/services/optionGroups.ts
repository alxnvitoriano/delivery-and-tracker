import type { PanelOptionGroup } from '../types'
import { request } from './api'

// Adicionais no painel: /api/option-groups. O lojista cuida dos grupos da loja
// dele; o ADMIN, dos de qualquer loja. O cliente recebe os grupos dentro de cada
// produto, em services/products.

// Opção que o painel envia. Preço em reais, somado ao do produto
export interface OptionInput {
    // ausente nas novas; mantido nas outras, para os carrinhos continuarem valendo
    id?: string
    name: string
    price: number
    isAvailable: boolean
}

export interface OptionGroupInput {
    name: string
    // 0: o grupo é opcional
    minChoices: number
    maxChoices: number
    // na ordem em que o cliente vê
    options: OptionInput[]
    // produtos da loja em que o grupo vale
    productIds: string[]
}

const groupPath = (id: string) => `/option-groups/${encodeURIComponent(id)}`

const unwrap = async (response: Promise<{ optionGroup: PanelOptionGroup }>) =>
    (await response).optionGroup

export const listOptionGroups = async (
    storeId: string,
    signal?: AbortSignal
) => {
    const data = await request<{ optionGroups: PanelOptionGroup[] }>(
        '/option-groups',
        { query: { storeId }, signal }
    )
    return data.optionGroups
}

export const createOptionGroup = (input: OptionGroupInput, storeId: string) =>
    unwrap(
        request('/option-groups', {
            method: 'POST',
            body: { ...input, storeId },
        })
    )

// troca o grupo inteiro: opções e produtos que não forem enviados saem
export const updateOptionGroup = (id: string, input: OptionGroupInput) =>
    unwrap(request(groupPath(id), { method: 'PUT', body: input }))

// liga ou desliga só uma opção, sem mexer no resto do grupo
export const setOptionAvailability = (
    id: string,
    optionId: string,
    isAvailable: boolean
) =>
    unwrap(
        request(`${groupPath(id)}/options/${encodeURIComponent(optionId)}`, {
            method: 'PATCH',
            body: { isAvailable },
        })
    )

export const deleteOptionGroup = async (id: string) => {
    await request(groupPath(id), { method: 'DELETE' })
}

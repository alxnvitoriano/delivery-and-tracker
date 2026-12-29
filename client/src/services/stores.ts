import type {
    AdminStore,
    PanelStore,
    PaymentAccount,
    ShowcaseStore,
    StoreLocation,
    StoreStatus,
} from '../types'
import { request } from './api'

// Lojas do painel (/api/stores). O ADMIN lista e cria lojas; ler e editar uma
// loja é do ADMIN ou dos lojistas dela. Valores em reais.

export interface NewStoreInput {
    name: string
    category: string
    phone: string
    deliveryFee: number
    // null: a entrega nunca é grátis
    freeDeliveryAbove: number | null
    minOrder: number
}

// o que o lojista muda na loja; a situação na vitrine e o link não mudam por aqui
export type StoreChange = Partial<
    Pick<
        PanelStore,
        | 'name'
        | 'category'
        | 'description'
        | 'phone'
        | 'logo'
        | 'deliveryFee'
        | 'freeDeliveryAbove'
        | 'minOrder'
        | 'isOpen'
    >
>

const storePath = (id: string, action?: string) =>
    `/stores/${encodeURIComponent(id)}${action ? `/${action}` : ''}`

// só ADMIN: todas, da mais antiga para a mais nova, com o checklist da aprovação
export const listStores = async (signal?: AbortSignal) => {
    const data = await request<{ stores: AdminStore[] }>('/stores', { signal })
    return data.stores
}

// Decisões da plataforma: aprovar ou reativar (ACTIVE), recusar e suspender.
// Recusar e suspender levam o motivo, que vai para o lojista.
export type StoreDecision =
    | { status: Extract<StoreStatus, 'ACTIVE'> }
    | { status: Extract<StoreStatus, 'REJECTED' | 'SUSPENDED'>; reason: string }

// só ADMIN
export const changeStoreStatus = async (
    id: string,
    decision: StoreDecision
) => {
    const data = await request<{ store: PanelStore }>(storePath(id, 'status'), {
        method: 'PATCH',
        body: decision,
    })
    return data.store
}

// só ADMIN: a loja nasce fechada e fora da vitrine, até a aprovação
export const createStore = async (input: NewStoreInput) => {
    const data = await request<{ store: PanelStore }>('/stores', {
        method: 'POST',
        body: input,
    })
    return data.store
}

export const getStore = async (id: string, signal?: AbortSignal) => {
    const data = await request<{ store: PanelStore }>(storePath(id), { signal })
    return data.store
}

export const updateStore = async (id: string, change: StoreChange) => {
    const data = await request<{ store: PanelStore }>(storePath(id), {
        method: 'PATCH',
        body: change,
    })
    return data.store
}

// endereço da loja, com o ponto confirmado no mapa: de onde saem as rotas
export const saveStoreLocation = async (
    id: string,
    location: StoreLocation
) => {
    const data = await request<{ store: PanelStore }>(
        storePath(id, 'location'),
        {
            method: 'PUT',
            body: location,
        }
    )
    return data.store
}

// ---- conta do Mercado Pago da loja, para receber online ----

export const getPaymentAccount = async (id: string, signal?: AbortSignal) => {
    const data = await request<{ account: PaymentAccount }>(
        storePath(id, 'payment-account'),
        { signal }
    )
    return data.account
}

// Começa a conexão: devolve a página do Mercado Pago em que a loja autoriza a
// conta. Ela volta para /conectar-mercado-pago.
export const startPaymentAccount = async (id: string) => {
    const data = await request<{ url: string }>(
        storePath(id, 'payment-account/connect'),
        { method: 'POST' }
    )
    return data.url
}

// termina a conexão com o que o Mercado Pago mandou de volta
export const finishPaymentAccount = (input: { code: string; state: string }) =>
    request<{ storeId: string; account: PaymentAccount }>(
        '/stores/payment-account/callback',
        { method: 'POST', body: input }
    )

export const disconnectPaymentAccount = async (id: string) => {
    const data = await request<{ account: PaymentAccount }>(
        storePath(id, 'payment-account'),
        { method: 'DELETE' }
    )
    return data.account
}

// ---- vitrine (público): só as lojas aprovadas ----

// abertas primeiro, depois pelo nome
export const listShowcaseStores = async (signal?: AbortSignal) => {
    const data = await request<{ stores: ShowcaseStore[] }>(
        '/showcase/stores',
        { optionalAuth: true, signal }
    )
    return data.stores
}

// A loja do link de convite para entregadores: só o nome. Vale também para a
// que ainda espera a aprovação da plataforma; as outras respondem 404.
export const getPartnerInvite = async (slug: string, signal?: AbortSignal) => {
    const data = await request<{ store: { slug: string; name: string } }>(
        `/showcase/stores/${encodeURIComponent(slug)}/partner-invite`,
        { optionalAuth: true, signal }
    )
    return data.store
}

// loja fora da vitrine ou inexistente: 404
export const getShowcaseStore = async (slug: string, signal?: AbortSignal) => {
    const data = await request<{ store: ShowcaseStore }>(
        `/showcase/stores/${encodeURIComponent(slug)}`,
        {
            optionalAuth: true,
            signal,
        }
    )
    return data.store
}

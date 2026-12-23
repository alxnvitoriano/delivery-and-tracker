import type { StoreStatus } from '../enums/StoreStatus.js'
import type { Store } from '../generated/prisma/client.js'
import { locationOf, type StoreChecklistCounts, type StoreLocationData } from '../repositories/StoreRepository.js'

// A loja como o painel vê (ADMIN e o LOJISTA dela). Valores em reais.
export interface PanelStore {
    id: string
    slug: string
    name: string
    category: string
    description: string
    phone: string
    logo: string
    status: StoreStatus
    // motivo da recusa ou da suspensão ("" nas outras situações)
    statusReason: string
    // última decisão da plataforma; null enquanto a inscrição espera
    statusChangedAt: Date | null
    isOpen: boolean
    // null enquanto o endereço não foi cadastrado
    location: StoreLocationData | null
    deliveryFee: number
    // null: a entrega nunca é grátis
    freeDeliveryAbove: number | null
    minOrder: number
    createdAt: Date
    updatedAt: Date
}

const toReais = (cents: number): number => cents / 100

export const toPanelStore = (store: Store): PanelStore => ({
    id: store.id,
    slug: store.slug,
    name: store.name,
    category: store.category,
    description: store.description,
    phone: store.phone,
    logo: store.logo,
    status: store.status,
    statusReason: store.statusReason,
    statusChangedAt: store.statusChangedAt,
    isOpen: store.isOpen,
    location: locationOf(store),
    deliveryFee: toReais(store.deliveryFeeCents),
    freeDeliveryAbove: store.freeDeliveryAboveCents === null ? null : toReais(store.freeDeliveryAboveCents),
    minOrder: toReais(store.minOrderCents),
    createdAt: store.createdAt,
    updatedAt: store.updatedAt,
})

// Na lista do ADMIN, cada loja vem com o que ele confere antes de aprovar. O
// endereço (location) e o telefone já estão na loja.
export interface AdminStore extends PanelStore {
    checklist: StoreChecklistCounts
}

export const toAdminStore = (store: Store, counts: StoreChecklistCounts | undefined): AdminStore => ({
    ...toPanelStore(store),
    checklist: counts ?? { activeProducts: 0, deliveryPartners: 0 },
})

// A loja como o cliente vê na vitrine: sem situação, motivo nem coordenadas.
export interface ShowcaseStore {
    id: string
    slug: string
    name: string
    description: string
    phone: string
    logo: string
    // fechada: dá para ver o cardápio, mas não para pedir
    isOpen: boolean
    deliveryFee: number
    freeDeliveryAbove: number | null
    minOrder: number
    // onde fica; null enquanto a loja não cadastrou o endereço
    address: { address: string; city: string; state: string } | null
}

export const toShowcaseStore = (store: Store): ShowcaseStore => {
    const location = locationOf(store)
    return {
        id: store.id,
        slug: store.slug,
        name: store.name,
        description: store.description,
        phone: store.phone,
        logo: store.logo,
        isOpen: store.isOpen,
        deliveryFee: toReais(store.deliveryFeeCents),
        freeDeliveryAbove: store.freeDeliveryAboveCents === null ? null : toReais(store.freeDeliveryAboveCents),
        minOrder: toReais(store.minOrderCents),
        address: location && { address: location.address, city: location.city, state: location.state },
    }
}

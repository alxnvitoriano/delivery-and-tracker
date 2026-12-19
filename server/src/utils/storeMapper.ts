import type { StoreStatus } from '../enums/StoreStatus.js'
import type { Store } from '../generated/prisma/client.js'
import { locationOf, type StoreLocationData } from '../repositories/StoreRepository.js'

// A loja como o painel vê (ADMIN e o LOJISTA dela). Valores em reais.
export interface PanelStore {
    id: string
    slug: string
    name: string
    description: string
    phone: string
    logo: string
    status: StoreStatus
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
    description: store.description,
    phone: store.phone,
    logo: store.logo,
    status: store.status,
    isOpen: store.isOpen,
    location: locationOf(store),
    deliveryFee: toReais(store.deliveryFeeCents),
    freeDeliveryAbove: store.freeDeliveryAboveCents === null ? null : toReais(store.freeDeliveryAboveCents),
    minOrder: toReais(store.minOrderCents),
    createdAt: store.createdAt,
    updatedAt: store.updatedAt,
})

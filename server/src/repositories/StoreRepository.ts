import type { PrismaClient, Store } from '../generated/prisma/client.js'
import { PartnerStatus } from '../enums/PartnerStatus.js'
import type { StoreStatus } from '../enums/StoreStatus.js'

export interface StoreLocationData {
    address: string
    city: string
    state: string
    zip: string
    lat: number
    lng: number
}

// endereço completo da loja, ou null enquanto ela não cadastrou (o banco
// garante que os seis campos vêm juntos)
export const locationOf = (store: Store): StoreLocationData | null =>
    store.address !== null &&
    store.city !== null &&
    store.state !== null &&
    store.zip !== null &&
    store.lat !== null &&
    store.lng !== null
        ? { address: store.address, city: store.city, state: store.state, zip: store.zip, lat: store.lat, lng: store.lng }
        : null

export interface NewStoreData {
    slug: string
    name: string
    category: string
    description: string
    phone: string
    status: StoreStatus
    isOpen: boolean
    deliveryFeeCents: number
    freeDeliveryAboveCents: number | null
    minOrderCents: number
}

export type StoreSettingsUpdate = Partial<
    Pick<
        Store,
        | 'name'
        | 'category'
        | 'description'
        | 'phone'
        | 'logo'
        | 'deliveryFeeCents'
        | 'freeDeliveryAboveCents'
        | 'minOrderCents'
        | 'isOpen'
    >
>

// decisão da plataforma sobre a loja
export interface StoreStatusChange {
    status: StoreStatus
    // "" ao aprovar ou reativar
    statusReason: string
    statusChangedAt: Date
}

// o que o ADMIN confere antes de aprovar: produtos à venda e entregadores ativos
export interface StoreChecklistCounts {
    activeProducts: number
    deliveryPartners: number
}

export interface StoreRepository {
    findById(id: string): Promise<Store | null>
    findBySlug(slug: string): Promise<Store | null>
    // as que existirem, em qualquer ordem (a loja de cada produto da vitrine)
    findManyByIds(ids: string[]): Promise<Store[]>
    // numa situação, em qualquer ordem (a vitrine lista as ACTIVE)
    listByStatus(status: StoreStatus): Promise<Store[]>
    // todas, da mais antiga para a mais nova
    list(): Promise<Store[]>
    create(data: NewStoreData): Promise<Store>
    update(id: string, data: StoreSettingsUpdate): Promise<Store>
    // Loja principal: a mais antiga, que é a loja 1 criada pela migration de
    // várias lojas. Transição: até existir o painel do lojista, o painel atual
    // (ADMIN) cadastra produtos, entregadores e o endereço nela.
    findPrimary(): Promise<Store | null>
    updateLocation(id: string, data: StoreLocationData): Promise<Store>
    setStatus(id: string, change: StoreStatusChange): Promise<Store>
    // por loja; a que não tem nada fica fora do mapa
    checklistCounts(): Promise<Map<string, StoreChecklistCounts>>
}

export class PrismaStoreRepository implements StoreRepository {
    constructor(private readonly prisma: PrismaClient) {}

    findById(id: string) {
        return this.prisma.store.findUnique({ where: { id } })
    }

    findBySlug(slug: string) {
        return this.prisma.store.findUnique({ where: { slug } })
    }

    findManyByIds(ids: string[]) {
        return this.prisma.store.findMany({ where: { id: { in: ids } } })
    }

    listByStatus(status: StoreStatus) {
        return this.prisma.store.findMany({ where: { status } })
    }

    findPrimary() {
        return this.prisma.store.findFirst({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    }

    list() {
        return this.prisma.store.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    }

    create(data: NewStoreData) {
        return this.prisma.store.create({ data })
    }

    update(id: string, data: StoreSettingsUpdate) {
        return this.prisma.store.update({ where: { id }, data })
    }

    updateLocation(id: string, data: StoreLocationData) {
        return this.prisma.store.update({ where: { id }, data })
    }

    setStatus(id: string, change: StoreStatusChange) {
        return this.prisma.store.update({ where: { id }, data: change })
    }

    async checklistCounts() {
        const stores = await this.prisma.store.findMany({
            select: {
                id: true,
                _count: {
                    select: {
                        products: { where: { isActive: true } },
                        deliveryPartners: { where: { status: PartnerStatus.APPROVED, user: { isActive: true } } },
                    },
                },
            },
        })
        return new Map(
            stores.map((store) => [
                store.id,
                { activeProducts: store._count.products, deliveryPartners: store._count.deliveryPartners },
            ])
        )
    }
}

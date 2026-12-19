import type { PrismaClient, Store } from '../generated/prisma/client.js'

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

export interface StoreRepository {
    findById(id: string): Promise<Store | null>
    // Loja principal: a mais antiga, que é a loja 1 criada pela migration de
    // várias lojas. Transição: até existir o painel do lojista, o painel atual
    // (ADMIN) cadastra produtos, entregadores e o endereço nela.
    findPrimary(): Promise<Store | null>
    updateLocation(id: string, data: StoreLocationData): Promise<Store>
}

export class PrismaStoreRepository implements StoreRepository {
    constructor(private readonly prisma: PrismaClient) {}

    findById(id: string) {
        return this.prisma.store.findUnique({ where: { id } })
    }

    findPrimary() {
        return this.prisma.store.findFirst({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    }

    updateLocation(id: string, data: StoreLocationData) {
        return this.prisma.store.update({ where: { id }, data })
    }
}

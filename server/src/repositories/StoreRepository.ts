import type { PrismaClient, StoreLocation } from '../generated/prisma/client.js'

export interface StoreLocationData {
    address: string
    city: string
    state: string
    zip: string
    lat: number
    lng: number
}

// A loja tem um endereço só (linha de id 1)
export interface StoreRepository {
    find(): Promise<StoreLocation | null>
    save(data: StoreLocationData): Promise<StoreLocation>
}

const STORE_ID = 1

export class PrismaStoreRepository implements StoreRepository {
    constructor(private readonly prisma: PrismaClient) {}

    find() {
        return this.prisma.storeLocation.findUnique({ where: { id: STORE_ID } })
    }

    save(data: StoreLocationData) {
        return this.prisma.storeLocation.upsert({
            where: { id: STORE_ID },
            create: { id: STORE_ID, ...data },
            update: data,
        })
    }
}

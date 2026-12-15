import type { Address, Prisma, PrismaClient } from '../generated/prisma/client.js'

export interface AddressData {
    label: string
    address: string
    city: string
    state: string
    zip: string
    lat: number | null
    lng: number | null
}

export type AddressUpdate = Partial<AddressData>

export interface AddressRepository {
    // o padrão primeiro, depois os mais recentes
    listByUser(userId: string): Promise<Address[]>
    findOwned(id: string, userId: string): Promise<Address | null>
    // O primeiro endereço do cliente vira o padrão. Devolve null se ele já
    // tiver `limit` endereços.
    create(userId: string, data: AddressData, options: { isDefault: boolean; limit: number }): Promise<Address | null>
    // makeDefault desmarca o padrão anterior. Devolve null se o endereço não for do cliente.
    update(id: string, userId: string, data: AddressUpdate, makeDefault: boolean): Promise<Address | null>
    // Se o apagado era o padrão, o mais recente que sobrar assume.
    // Devolve false se o endereço não for do cliente.
    delete(id: string, userId: string): Promise<boolean>
}

const LIST_ORDER: Prisma.AddressOrderByWithRelationInput[] = [{ isDefault: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]

// Cada operação roda numa transação que começa travando a linha do cliente:
// dois cliques seguidos em "salvar" não deixam dois endereços padrão nem
// passam do limite.
export class PrismaAddressRepository implements AddressRepository {
    constructor(private readonly prisma: PrismaClient) {}

    listByUser(userId: string) {
        return this.prisma.address.findMany({ where: { userId }, orderBy: LIST_ORDER })
    }

    findOwned(id: string, userId: string) {
        return this.prisma.address.findFirst({ where: { id, userId } })
    }

    create(userId: string, data: AddressData, { isDefault, limit }: { isDefault: boolean; limit: number }) {
        return this.prisma.$transaction(async (tx) => {
            await lockUser(tx, userId)
            const count = await tx.address.count({ where: { userId } })
            if (count >= limit) return null

            const makeDefault = isDefault || count === 0
            if (makeDefault) await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } })
            return tx.address.create({ data: { ...data, userId, isDefault: makeDefault } })
        })
    }

    update(id: string, userId: string, data: AddressUpdate, makeDefault: boolean) {
        return this.prisma.$transaction(async (tx) => {
            await lockUser(tx, userId)
            const current = await tx.address.findFirst({ where: { id, userId } })
            if (!current) return null

            if (makeDefault && !current.isDefault) {
                await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } })
            }
            return tx.address.update({ where: { id }, data: makeDefault ? { ...data, isDefault: true } : data })
        })
    }

    delete(id: string, userId: string) {
        return this.prisma.$transaction(async (tx) => {
            await lockUser(tx, userId)
            const current = await tx.address.findFirst({ where: { id, userId } })
            if (!current) return false

            await tx.address.delete({ where: { id } })
            if (current.isDefault) {
                const next = await tx.address.findFirst({ where: { userId }, orderBy: LIST_ORDER })
                if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } })
            }
            return true
        })
    }
}

// NO KEY UPDATE: enfileira as operações de endereço do mesmo cliente sem
// bloquear outras tabelas que só referenciam o usuário
async function lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`
}

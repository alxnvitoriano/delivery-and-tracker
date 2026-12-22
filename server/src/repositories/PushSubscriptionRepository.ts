import type { PrismaClient } from '../generated/prisma/client.js'

// aparelhos por conta; acima disso, os mais antigos saem (um aparelho trocado
// ou um navegador reinstalado deixa a inscrição velha para trás)
export const MAX_PUSH_DEVICES_PER_USER = 10

// o que o navegador entrega ao ativar as notificações
export interface PushSubscriptionData {
    endpoint: string
    p256dh: string
    auth: string
}

export interface StoredPushSubscription extends PushSubscriptionData {
    id: string
    userId: string
}

export interface PushSubscriptionRepository {
    // o mesmo aparelho (endpoint) passa para quem ativou por último
    save(userId: string, data: PushSubscriptionData): Promise<void>
    // só apaga se o aparelho for dessa conta
    remove(userId: string, endpoint: string): Promise<void>
    listForUsers(userIds: readonly string[]): Promise<StoredPushSubscription[]>
    // o serviço de push disse que a inscrição não existe mais
    removeByEndpoint(endpoint: string): Promise<void>
}

const FIELDS = { id: true, userId: true, endpoint: true, p256dh: true, auth: true } as const

export class PrismaPushSubscriptionRepository implements PushSubscriptionRepository {
    constructor(private readonly prisma: PrismaClient) {}

    async save(userId: string, data: PushSubscriptionData) {
        await this.prisma.$transaction(async (tx) => {
            await tx.pushSubscription.upsert({
                where: { endpoint: data.endpoint },
                create: { userId, ...data },
                update: { userId, p256dh: data.p256dh, auth: data.auth },
            })
            const extra = await tx.pushSubscription.findMany({
                where: { userId },
                orderBy: { updatedAt: 'desc' },
                skip: MAX_PUSH_DEVICES_PER_USER,
                select: { id: true },
            })
            if (extra.length > 0) {
                await tx.pushSubscription.deleteMany({ where: { id: { in: extra.map((row) => row.id) } } })
            }
        })
    }

    async remove(userId: string, endpoint: string) {
        await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })
    }

    listForUsers(userIds: readonly string[]) {
        if (userIds.length === 0) return Promise.resolve([])
        return this.prisma.pushSubscription.findMany({ where: { userId: { in: [...userIds] } }, select: FIELDS })
    }

    async removeByEndpoint(endpoint: string) {
        await this.prisma.pushSubscription.deleteMany({ where: { endpoint } })
    }
}

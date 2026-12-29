import { PaymentAccountStatus } from '../enums/PaymentAccountStatus.js'
import type { PaymentAccount, PrismaClient } from '../generated/prisma/client.js'

// tokens já cifrados
export interface PaymentAccountTokens {
    accessToken: string
    refreshToken: string | null
    expiresAt: Date
}

export interface ConnectedAccountData extends PaymentAccountTokens {
    storeId: string
    // user_id do vendedor no Mercado Pago
    providerUserId: string
    connectedAt: Date
}

export interface PaymentAccountRepository {
    findById(id: string): Promise<PaymentAccount | null>
    // A conta em uso pela loja: a que recebe (CONNECTED) ou a que precisa de nova
    // autorização (RECONNECT). null: nunca conectou, ou desconectou.
    findCurrent(storeId: string): Promise<PaymentAccount | null>
    // a mesma pessoa pode ter mais de uma loja recebendo na mesma conta
    listByProviderUserId(providerUserId: string): Promise<PaymentAccount[]>
    // Passa a ser a conta da loja, nova ou já conhecida; a anterior, se houver,
    // fica desconectada
    connect(data: ConnectedAccountData): Promise<PaymentAccount>
    disconnect(storeId: string): Promise<void>
    // O Mercado Pago recusou este token. Nada muda se a conta já tem outro (foi
    // renovada ou reconectada enquanto isso) ou se não é mais a da loja.
    markReconnect(id: string, refusedAccessToken: string): Promise<void>
    // Reserva a renovação para quem chamou; false se outra requisição a começou
    // depois de staleBefore
    claimRenewal(id: string, now: Date, staleBefore: Date): Promise<boolean>
    saveRenewal(id: string, tokens: PaymentAccountTokens): Promise<void>
}

const IN_USE = [PaymentAccountStatus.CONNECTED, PaymentAccountStatus.RECONNECT]

export class PrismaPaymentAccountRepository implements PaymentAccountRepository {
    constructor(private readonly prisma: PrismaClient) {}

    findById(id: string) {
        return this.prisma.paymentAccount.findUnique({ where: { id } })
    }

    findCurrent(storeId: string) {
        return this.prisma.paymentAccount.findFirst({
            where: { storeId, status: { in: IN_USE } },
            orderBy: { connectedAt: 'desc' },
        })
    }

    listByProviderUserId(providerUserId: string) {
        return this.prisma.paymentAccount.findMany({ where: { providerUserId }, orderBy: { id: 'asc' } })
    }

    connect({ storeId, providerUserId, ...tokens }: ConnectedAccountData) {
        const data = { ...tokens, status: PaymentAccountStatus.CONNECTED, renewingAt: null }
        return this.prisma.$transaction(async (tx) => {
            // antes da nova: o banco só aceita uma conta CONNECTED por loja
            await tx.paymentAccount.updateMany({
                where: { storeId, providerUserId: { not: providerUserId }, status: { in: IN_USE } },
                data: { status: PaymentAccountStatus.DISCONNECTED },
            })
            return tx.paymentAccount.upsert({
                where: { storeId_providerUserId: { storeId, providerUserId } },
                create: { storeId, providerUserId, ...data },
                update: data,
            })
        })
    }

    async disconnect(storeId: string) {
        await this.prisma.paymentAccount.updateMany({
            where: { storeId, status: { in: IN_USE } },
            data: { status: PaymentAccountStatus.DISCONNECTED },
        })
    }

    async markReconnect(id: string, refusedAccessToken: string) {
        await this.prisma.paymentAccount.updateMany({
            where: { id, accessToken: refusedAccessToken, status: PaymentAccountStatus.CONNECTED },
            data: { status: PaymentAccountStatus.RECONNECT },
        })
    }

    async claimRenewal(id: string, now: Date, staleBefore: Date) {
        const { count } = await this.prisma.paymentAccount.updateMany({
            where: { id, OR: [{ renewingAt: null }, { renewingAt: { lt: staleBefore } }] },
            data: { renewingAt: now },
        })
        return count > 0
    }

    async saveRenewal(id: string, tokens: PaymentAccountTokens) {
        await this.prisma.paymentAccount.update({ where: { id }, data: { ...tokens, renewingAt: null } })
    }
}

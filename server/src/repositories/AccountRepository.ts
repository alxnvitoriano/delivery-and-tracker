import type { PrismaClient } from '../generated/prisma/client.js'

// o que fica no lugar dos dados pessoais de uma conta excluída
export const ERASED_NAME = 'Conta excluída'
export const ERASED_ADDRESS = 'Endereço removido a pedido do cliente'
// único por conta (o e-mail é único) e num domínio que não recebe e-mail
export const erasedEmail = (userId: string): string => `excluida-${userId}@contas.invalid`

export interface AccountErasure {
    userId: string
    // hash de uma senha aleatória: ninguém mais entra na conta
    passwordHash: string
    at: Date
}

// Exclusão da conta a pedido do titular (LGPD, art. 18). Os pedidos ficam,
// porque são o registro de venda das lojas, mas sem o endereço de entrega; o
// cliente deles passa a ser "Conta excluída". As notas também ficam, sem o
// comentário: elas fazem a média dos produtos.
export interface AccountRepository {
    // tudo numa transação: ou a conta inteira é apagada, ou nada muda
    erase(erasure: AccountErasure): Promise<void>
}

export class PrismaAccountRepository implements AccountRepository {
    constructor(private readonly prisma: PrismaClient) {}

    async erase({ userId, passwordHash, at }: AccountErasure): Promise<void> {
        await this.prisma.$transaction([
            this.prisma.user.update({
                where: { id: userId },
                data: {
                    name: ERASED_NAME,
                    email: erasedEmail(userId),
                    password: passwordHash,
                    phone: '',
                    avatar: '',
                    isActive: false,
                    // derruba os access tokens já emitidos
                    tokenVersion: { increment: 1 },
                    failedLoginAttempts: 0,
                    lockedUntil: null,
                    lastLoginAt: null,
                    deletedAt: at,
                },
            }),
            this.prisma.address.deleteMany({ where: { userId } }),
            this.prisma.refreshToken.deleteMany({ where: { userId } }),
            this.prisma.passwordResetToken.deleteMany({ where: { userId } }),
            this.prisma.pushSubscription.deleteMany({ where: { userId } }),
            this.prisma.review.updateMany({ where: { userId }, data: { comment: '' } }),
            this.prisma.order.updateMany({
                where: { userId },
                data: {
                    shippingLabel: '',
                    shippingAddress: ERASED_ADDRESS,
                    shippingZip: '',
                    shippingLat: null,
                    shippingLng: null,
                },
            }),
        ])
    }
}

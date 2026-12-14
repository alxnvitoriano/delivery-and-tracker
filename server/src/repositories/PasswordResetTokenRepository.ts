import type { PasswordResetToken, PrismaClient } from '../generated/prisma/client.js'

export interface NewPasswordResetToken {
    userId: string
    tokenHash: string
    expiresAt: Date
}

export interface PasswordResetTokenRepository {
    create(data: NewPasswordResetToken): Promise<PasswordResetToken>
    findByHash(tokenHash: string): Promise<PasswordResetToken | null>
    // true só para a primeira chamada: garante o uso único mesmo com requisições simultâneas
    markUsed(id: string, now: Date): Promise<boolean>
    invalidateAllForUser(userId: string, now: Date): Promise<void>
}

export class PrismaPasswordResetTokenRepository implements PasswordResetTokenRepository {
    constructor(private readonly prisma: PrismaClient) {}

    create(data: NewPasswordResetToken) {
        return this.prisma.passwordResetToken.create({ data })
    }

    findByHash(tokenHash: string) {
        return this.prisma.passwordResetToken.findUnique({ where: { tokenHash } })
    }

    async markUsed(id: string, now: Date) {
        const result = await this.prisma.passwordResetToken.updateMany({
            where: { id, usedAt: null },
            data: { usedAt: now },
        })
        return result.count === 1
    }

    async invalidateAllForUser(userId: string, now: Date) {
        await this.prisma.passwordResetToken.updateMany({
            where: { userId, usedAt: null },
            data: { usedAt: now },
        })
    }
}

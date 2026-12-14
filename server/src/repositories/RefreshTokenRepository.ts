import { randomUUID } from 'node:crypto'
import type { PrismaClient, RefreshToken } from '../generated/prisma/client.js'

export interface NewRefreshToken {
    userId: string
    tokenHash: string
    familyId: string
    expiresAt: Date
}

export interface RefreshTokenRepository {
    create(data: NewRefreshToken): Promise<RefreshToken>
    findByHash(tokenHash: string): Promise<RefreshToken | null>
    // Revoga o token atual e cria o próximo. Retorna null se o atual já tinha
    // sido usado (outra requisição chegou antes): o chamador trata como reutilização.
    rotate(currentId: string, next: NewRefreshToken, now: Date): Promise<RefreshToken | null>
    revokeFamily(familyId: string, now: Date): Promise<void>
    revokeAllForUser(userId: string, now: Date): Promise<void>
}

export class PrismaRefreshTokenRepository implements RefreshTokenRepository {
    constructor(private readonly prisma: PrismaClient) {}

    create(data: NewRefreshToken) {
        return this.prisma.refreshToken.create({ data })
    }

    findByHash(tokenHash: string) {
        return this.prisma.refreshToken.findUnique({ where: { tokenHash } })
    }

    async rotate(currentId: string, next: NewRefreshToken, now: Date) {
        const nextId = randomUUID()
        // update condicional: só uma requisição consegue "reivindicar" o token atual
        const claimed = await this.prisma.refreshToken.updateMany({
            where: { id: currentId, revokedAt: null },
            data: { revokedAt: now, replacedById: nextId },
        })
        if (claimed.count === 0) return null
        return this.prisma.refreshToken.create({ data: { id: nextId, ...next } })
    }

    async revokeFamily(familyId: string, now: Date) {
        await this.prisma.refreshToken.updateMany({
            where: { familyId, revokedAt: null },
            data: { revokedAt: now },
        })
    }

    async revokeAllForUser(userId: string, now: Date) {
        await this.prisma.refreshToken.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: now },
        })
    }
}

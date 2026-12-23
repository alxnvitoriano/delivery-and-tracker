import type { PrismaClient } from '../generated/prisma/client.js'

export interface RateLimitHit {
    hits: number
    resetAt: Date
}

// Contagens dos limites de requisições. A chave já chega pronta (limitador + hash).
export interface RateLimitRepository {
    // soma 1 na chave; se a janela já acabou, recomeça em 1 com uma janela nova
    increment(key: string, now: Date, windowMs: number): Promise<RateLimitHit>
    // desfaz uma contagem (pedido que deu certo, quando só as falhas contam)
    decrement(key: string, now: Date): Promise<void>
    reset(key: string): Promise<void>
    // apaga as janelas que já acabaram; devolve quantas
    deleteExpired(now: Date): Promise<number>
}

export class PrismaRateLimitRepository implements RateLimitRepository {
    constructor(private readonly prisma: PrismaClient) {}

    async increment(key: string, now: Date, windowMs: number): Promise<RateLimitHit> {
        const resetAt = new Date(now.getTime() + windowMs)
        // uma instrução só: duas instâncias contando ao mesmo tempo não perdem tentativas
        const rows = await this.prisma.$queryRaw<{ hits: number; resetAt: Date }[]>`
            INSERT INTO "RateLimitCounter" ("key", "hits", "resetAt")
            VALUES (${key}, 1, ${resetAt})
            ON CONFLICT ("key") DO UPDATE SET
                "hits" = CASE WHEN "RateLimitCounter"."resetAt" <= ${now} THEN 1 ELSE "RateLimitCounter"."hits" + 1 END,
                "resetAt" = CASE WHEN "RateLimitCounter"."resetAt" <= ${now} THEN EXCLUDED."resetAt" ELSE "RateLimitCounter"."resetAt" END
            RETURNING "hits", "resetAt"`
        const row = rows[0]
        if (!row) throw new Error('RateLimitCounter: o banco não devolveu a contagem')
        return { hits: Number(row.hits), resetAt: new Date(row.resetAt) }
    }

    async decrement(key: string, now: Date) {
        await this.prisma.rateLimitCounter.updateMany({
            where: { key, resetAt: { gt: now }, hits: { gt: 0 } },
            data: { hits: { decrement: 1 } },
        })
    }

    async reset(key: string) {
        await this.prisma.rateLimitCounter.deleteMany({ where: { key } })
    }

    async deleteExpired(now: Date) {
        const { count } = await this.prisma.rateLimitCounter.deleteMany({ where: { resetAt: { lte: now } } })
        return count
    }
}

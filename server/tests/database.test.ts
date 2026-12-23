import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { createPrismaClient, type DatabaseAdapter } from '../src/prismaClient.js'
import { PrismaOrderRepository } from '../src/repositories/OrderRepository.js'
import { PrismaProductRepository } from '../src/repositories/ProductRepository.js'
import { PrismaReviewRepository } from '../src/repositories/ReviewRepository.js'
import { PrismaUserRepository } from '../src/repositories/UserRepository.js'

// acima dos 2 s que o Prisma espera por padrão para abrir uma transação
const SLOW_WAKE_MS = 2_500
const INT64 = 1

// Banco vazio de mentira, no lugar do adaptador da Neon: o Prisma por cima dele é o real.
// wakeMs é quanto a conexão da transação demora, como quando a Neon está ligando o banco.
function emptyDatabase({ wakeMs = 0 } = {}) {
    const calls = { transactions: 0 }
    const info = { provider: 'postgres' as const, adapterName: 'banco-de-teste' }
    const queries = {
        ...info,
        queryRaw: async ({ sql }: { sql: string }) =>
            /count\(/i.test(sql)
                ? { columnNames: ['_count$_all'], columnTypes: [INT64], rows: [['0']] }
                : { columnNames: [], columnTypes: [], rows: [] },
        executeRaw: async () => 0,
    }
    const connection = {
        ...queries,
        executeScript: async () => {},
        dispose: async () => {},
        startTransaction: async () => {
            calls.transactions += 1
            await sleep(wakeMs)
            return {
                ...queries,
                options: { usePhantomQuery: false },
                commit: async () => {},
                rollback: async () => {},
            }
        },
    }
    const adapter = { ...info, connect: async () => connection } as unknown as DatabaseAdapter
    return { prisma: createPrismaClient(adapter), calls }
}

describe('banco acordando', () => {
    it('a transação espera o banco ligar em vez de desistir em 2 segundos', async () => {
        const { prisma, calls } = emptyDatabase({ wakeMs: SLOW_WAKE_MS })
        assert.equal(await prisma.$transaction(async () => 'gravado'), 'gravado')
        assert.equal(calls.transactions, 1)
    })

    // consulta simples não tem o limite de espera das transações
    it('as listas de produtos, pedidos, avaliações e usuários não abrem transação', async () => {
        const { prisma, calls } = emptyDatabase()
        const page = { skip: 0, take: 10 }
        const empty = { items: [], total: 0 }
        const products = { ...page, searchTerms: [], includeHidden: false, sort: 'name' as const }
        assert.deepEqual(await new PrismaProductRepository(prisma).list(products), empty)
        assert.deepEqual(await new PrismaOrderRepository(prisma).list(page), empty)
        assert.deepEqual(await new PrismaReviewRepository(prisma).list(page), empty)
        assert.deepEqual(await new PrismaUserRepository(prisma).list(page), empty)
        assert.equal(calls.transactions, 0)
    })
})

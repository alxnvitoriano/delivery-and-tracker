import { PrismaClient } from './generated/prisma/client.js'

export type DatabaseAdapter = NonNullable<ConstructorParameters<typeof PrismaClient>[0]['adapter']>

// A Neon desliga o banco sem uso, e a primeira conexão espera ele ligar. O Prisma conta essa
// espera no maxWait e, no padrão (2 s), às vezes desistia: o primeiro acesso dava erro 500.
const TRANSACTION_MAX_WAIT_MS = 10_000

export const createPrismaClient = (adapter: DatabaseAdapter): PrismaClient =>
    new PrismaClient({ adapter, transactionOptions: { maxWait: TRANSACTION_MAX_WAIT_MS } })

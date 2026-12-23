import { config } from 'dotenv'
import { PrismaNeon } from '@prisma/adapter-neon'
import { createPrismaClient } from './prismaClient.js'

config({ path: ['.env.local', '.env'] })

// the app uses the pooled connection string
const adapter = new PrismaNeon({
    connectionString: process.env.DATABASE_URL!,
})

export const prisma = createPrismaClient(adapter)

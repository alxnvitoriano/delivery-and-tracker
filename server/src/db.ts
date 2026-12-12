import { config } from 'dotenv'
import { PrismaNeon } from '@prisma/adapter-neon'
import { PrismaClient } from './generated/prisma/client.js'

config({ path: ['.env.local', '.env'] })

// the app uses the pooled connection string
const adapter = new PrismaNeon({
    connectionString: process.env.DATABASE_URL!,
})

export const prisma = new PrismaClient({ adapter })

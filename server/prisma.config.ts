import { config } from 'dotenv'
import { defineConfig } from 'prisma/config'

// neon link writes .env.local, or .env if that file exists
config({ path: ['.env.local', '.env'] })

export default defineConfig({
    schema: 'prisma/schema.prisma',
    datasource: {
        // migrations need the direct (unpooled) connection. Read without env(), which
        // throws when the variable is missing: `prisma generate` does not touch the
        // database and must work in builds that have no database variables (Vercel).
        // Migration commands still refuse to run without it.
        url: process.env.DATABASE_URL_UNPOOLED,
    },
})

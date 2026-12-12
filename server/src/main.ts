import { prisma } from './db.js'

async function main() {
    const user = await prisma.user.create({
        data: {
            email: `ada-${Date.now()}@example.com`,
            name: 'Ada',
            // só um marcador: o app real deve guardar um hash (ex.: bcrypt)
            password: 'test-not-a-real-hash',
        },
    })
    const found = await prisma.user.findUnique({ where: { id: user.id } })
    console.log('User:', found)

    const [row] = await prisma.$queryRaw<
        { version: string }[]
    >`SELECT version()`
    console.log('Postgres version:', row.version)
}

main()
    .catch((error) => {
        console.error(error)
        process.exit(1)
    })
    .finally(() => prisma.$disconnect())

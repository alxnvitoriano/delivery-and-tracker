// Preenche o catálogo da loja principal (a loja 1) com os produtos de exemplo
// (scripts/data/sampleProducts.ts), só quando ele está vazio. É para
// desenvolvimento: recusa rodar em produção.
//
// Uso:
//   npm run seed-products
import { prisma } from '../src/db.js'
import { AppError } from '../src/errors/AppError.js'
import { buildSearchText } from '../src/utils/search.js'
import { validateCreateProduct } from '../src/validators/product.validator.js'
import { SAMPLE_PRODUCTS } from './data/sampleProducts.js'

async function main(): Promise<void> {
    // db.js já carregou o .env
    const branch = process.env.NEON_BRANCH ?? '(NEON_BRANCH não definido)'
    if (process.env.NODE_ENV === 'production' || branch === 'production') {
        throw new Error('O catálogo de exemplo é só para desenvolvimento. Nada foi alterado.')
    }

    // mesma validação da rota POST /api/products, antes de tocar no banco
    const products = SAMPLE_PRODUCTS.map((sample) => validateCreateProduct(sample))

    const store = await prisma.store.findFirst({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    if (!store) throw new Error('Nenhuma loja cadastrada: rode as migrations antes (npx prisma migrate deploy).')

    const existing = await prisma.product.count({ where: { storeId: store.id } })
    if (existing > 0) {
        console.log(`Nada a fazer: a loja ${store.name} já tem ${existing} produto(s) na branch ${branch}.`)
        return
    }

    // um único INSERT: ou entram todos, ou nenhum
    const { count } = await prisma.product.createMany({
        data: products.map((product) => ({
            ...product,
            storeId: store.id,
            searchText: buildSearchText(product.name, product.description),
        })),
    })
    console.log(`${count} produtos de exemplo criados na loja ${store.name}, branch ${branch}.`)
}

main()
    .catch((error: unknown) => {
        if (error instanceof AppError) {
            console.error(`Erro: ${error.message}`)
            if (error.details) console.error(error.details)
        } else {
            console.error(error instanceof Error ? `Erro: ${error.message}` : error)
        }
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())

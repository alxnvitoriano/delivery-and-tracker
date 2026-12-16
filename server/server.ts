import { createApp } from './src/app.js'
import { loadConfig } from './src/config/env.js'
import { prisma } from './src/db.js'
import { createPrismaRepositories } from './src/repositories/index.js'
import { ConsoleMailService } from './src/services/MailService.js'

// Lê o .env e falha logo na inicialização se faltar alguma variável obrigatória.
const config = loadConfig()

const app = createApp({
    config,
    repositories: createPrismaRepositories(prisma),
    // em produção o link de redefinição nunca vai para o log
    mailService: new ConsoleMailService({ revealLinks: config.nodeEnv !== 'production' }),
    backgroundJobs: true,
})

app.listen(config.port, () => {
    console.log(`Server is running at http://localhost:${config.port}`)
    console.log(`Pagamento online (Mercado Pago): ${config.payments.mercadoPago ? 'ligado' : 'desligado'}`)
})

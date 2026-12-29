import { createApp } from './src/app.js'
import { loadConfig } from './src/config/env.js'
import { prisma } from './src/db.js'
import { createPrismaRepositories } from './src/repositories/index.js'
import { BrevoMailService } from './src/services/BrevoMailService.js'
import { ConsoleMailService } from './src/services/MailService.js'

// Lê o .env e falha logo na inicialização se faltar alguma variável obrigatória.
const config = loadConfig()
const brevo = config.mail.brevo

const app = createApp({
    config,
    repositories: createPrismaRepositories(prisma),
    // sem o Brevo, os e-mails vão para o terminal; em produção, nem o link de redefinição vai para o log
    mailService: brevo
        ? new BrevoMailService(brevo)
        : new ConsoleMailService({ revealLinks: config.nodeEnv !== 'production' }),
    // no Vercel cada requisição roda numa função que pode ser congelada logo depois: um
    // timer não tem garantia de rodar. Lá, uma tarefa agendada (schedules, no
    // vercel.json) chama /api/payments/check
    backgroundJobs: !process.env.VERCEL,
})

app.listen(config.port, () => {
    console.log(`Server is running at http://localhost:${config.port}`)
    console.log(`Pagamento online (Mercado Pago): ${config.payments.mercadoPago ? 'ligado' : 'desligado'}`)
    console.log(`E-mail (Brevo): ${brevo ? `ligado, enviando como ${brevo.sender.email}` : 'desligado'}`)
    console.log(`Notificações do painel (push): ${config.push.vapid ? 'ligadas' : 'desligadas'}`)
    console.log(`Envio de fotos (Vercel Blob): ${config.images.blob ? 'ligado' : 'desligado'}`)
})

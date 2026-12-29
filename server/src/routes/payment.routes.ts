import { Router } from 'express'
import type { PaymentController } from '../controllers/PaymentController.js'

// Montado em /api/payments. Rotas sem login: a configuração do checkout, o webhook
// do Mercado Pago, que se identifica pela assinatura (x-signature), e a tarefa
// agendada do Vercel, que se identifica pela senha (CRON_SECRET).
export const createPaymentRouter = ({ controller }: { controller: PaymentController }): Router => {
    const router = Router()
    router.get('/config', controller.config)
    router.post('/webhook', controller.webhook)
    // o caminho também está em schedules, no vercel.json
    router.get('/check', controller.check)
    return router
}

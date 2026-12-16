import { Router } from 'express'
import type { PaymentController } from '../controllers/PaymentController.js'

// Montado em /api/payments. Rotas públicas: a configuração do checkout e o
// webhook do Mercado Pago, que se identifica pela assinatura (x-signature).
export const createPaymentRouter = ({ controller }: { controller: PaymentController }): Router => {
    const router = Router()
    router.get('/config', controller.config)
    router.post('/webhook', controller.webhook)
    return router
}

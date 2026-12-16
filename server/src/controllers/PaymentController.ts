import type { Request, Response } from 'express'
import type { PaymentService } from '../services/PaymentService.js'
import { sendSuccess } from '../utils/response.js'

// só o primeiro valor, se o cabeçalho ou a query vierem repetidos
const firstString = (value: unknown): string | undefined => {
    const first = Array.isArray(value) ? value[0] : value
    return typeof first === 'string' ? first : undefined
}

export class PaymentController {
    constructor(private readonly paymentService: PaymentService) {}

    // GET /api/payments/config (público): o checkout decide se mostra Pix e cartão online
    config = (_req: Request, res: Response): void => {
        sendSuccess(res, 200, { payments: this.paymentService.publicConfig() })
    }

    // POST /api/payments/webhook?data.id=ORD...&type=order (Mercado Pago)
    webhook = async (req: Request, res: Response): Promise<void> => {
        const body = (req.body ?? {}) as { type?: unknown; data?: { id?: unknown } }
        await this.paymentService.handleWebhook({
            signature: firstString(req.headers['x-signature']),
            requestId: firstString(req.headers['x-request-id']),
            // a assinatura usa o data.id da query; o corpo só serve de reserva
            dataId: firstString(req.query['data.id']) ?? firstString(body.data?.id),
            type: firstString(req.query.type) ?? firstString(body.type),
        })
        sendSuccess(res, 200, { received: true })
    }
}

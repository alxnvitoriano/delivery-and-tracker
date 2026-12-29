import type { Request, Response } from 'express'
import { Errors } from '../errors/AppError.js'
import type { PaymentService } from '../services/PaymentService.js'
import { sendSuccess } from '../utils/response.js'
import { isSameSecret } from '../utils/sameSecret.js'

// só o primeiro valor, se o cabeçalho ou a query vierem repetidos
const firstString = (value: unknown): string | undefined => {
    const first = Array.isArray(value) ? value[0] : value
    return typeof first === 'string' ? first : undefined
}

export class PaymentController {
    constructor(
        private readonly paymentService: PaymentService,
        // null: a tarefa agendada não está configurada
        private readonly checkSecret: string | null
    ) {}

    // GET /api/payments/config?storeId= (público): o checkout decide se mostra Pix e
    // cartão online, conforme a loja do carrinho
    config = async (req: Request, res: Response): Promise<void> => {
        const storeId = firstString(req.query.storeId)
        sendSuccess(res, 200, { payments: await this.paymentService.publicConfig(storeId) })
    }

    // POST /api/payments/webhook?data.id=123&type=payment (Mercado Pago)
    webhook = async (req: Request, res: Response): Promise<void> => {
        const body = (req.body ?? {}) as { type?: unknown; user_id?: unknown; data?: { id?: unknown } }
        await this.paymentService.handleWebhook({
            signature: firstString(req.headers['x-signature']),
            requestId: firstString(req.headers['x-request-id']),
            // a assinatura usa o data.id da query; o corpo só serve de reserva
            dataId: firstString(req.query['data.id']) ?? firstString(body.data?.id),
            type: firstString(req.query.type) ?? firstString(body.type),
            sellerId: firstString(typeof body.user_id === 'number' ? String(body.user_id) : body.user_id),
        })
        sendSuccess(res, 200, { received: true })
    }

    // GET /api/payments/check (tarefa agendada do Vercel): confere os pagamentos pendentes.
    // Pode rodar mais de uma vez ou ao mesmo tempo que um aviso do Mercado Pago.
    check = async (req: Request, res: Response): Promise<void> => {
        if (this.checkSecret === null) {
            // aparece nos registros do Vercel a cada chamada da tarefa, até configurar
            if (this.paymentService.enabled) {
                console.error('Falta o CRON_SECRET: os pagamentos pendentes não estão sendo conferidos')
            }
            throw Errors.notFound('Rota não encontrada.')
        }
        const authorization = req.headers.authorization ?? ''
        if (!isSameSecret(authorization, `Bearer ${this.checkSecret}`)) throw Errors.checkSecretInvalid()
        res.set('Cache-Control', 'no-store')
        sendSuccess(res, 200, { checked: await this.paymentService.checkPending() })
    }
}

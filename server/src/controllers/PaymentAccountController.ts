import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { PaymentAccountService } from '../services/PaymentAccountService.js'
import { sendSuccess } from '../utils/response.js'
import { validateConnectCallback } from '../validators/paymentAccount.validator.js'
import { validateStoreId } from '../validators/store.validator.js'

// A conta do Mercado Pago em que a loja recebe os pagamentos online
export class PaymentAccountController {
    constructor(private readonly paymentAccounts: PaymentAccountService) {}

    // GET /api/stores/:id/payment-account (ADMIN ou LOJISTA da loja)
    get = async (req: Request, res: Response): Promise<void> => {
        const account = await this.paymentAccounts.status(validateStoreId(req.params.id), getAuthUser(req))
        sendSuccess(res, 200, { account })
    }

    // POST /api/stores/:id/payment-account/connect (ADMIN ou LOJISTA da loja): a
    // página do Mercado Pago em que o dono da conta autoriza
    connect = async (req: Request, res: Response): Promise<void> => {
        const url = await this.paymentAccounts.start(validateStoreId(req.params.id), getAuthUser(req))
        sendSuccess(res, 200, { url })
    }

    // POST /api/stores/payment-account/callback { code, state } (quem começou)
    callback = async (req: Request, res: Response): Promise<void> => {
        sendSuccess(res, 200, await this.paymentAccounts.finish(validateConnectCallback(req.body), getAuthUser(req)))
    }

    // DELETE /api/stores/:id/payment-account (ADMIN ou LOJISTA da loja)
    disconnect = async (req: Request, res: Response): Promise<void> => {
        const account = await this.paymentAccounts.disconnect(validateStoreId(req.params.id), getAuthUser(req))
        sendSuccess(res, 200, { account })
    }
}

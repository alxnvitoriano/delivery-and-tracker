import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { PushService } from '../services/PushService.js'
import { sendSuccess } from '../utils/response.js'
import { validatePushEndpoint, validatePushSubscription } from '../validators/push.validator.js'

// Notificações do painel no aparelho de quem está logado (lojista ou ADMIN).
export class PushController {
    constructor(private readonly pushService: PushService) {}

    // GET /api/push/public-key: se o servidor envia notificações, e a chave para o navegador
    status = (_req: Request, res: Response): void => {
        sendSuccess(res, 200, this.pushService.status())
    }

    // POST /api/push/subscriptions: este aparelho passa a receber os avisos
    subscribe = async (req: Request, res: Response): Promise<void> => {
        await this.pushService.subscribe(getAuthUser(req).id, validatePushSubscription(req.body))
        sendSuccess(res, 201, { subscribed: true })
    }

    // DELETE /api/push/subscriptions: este aparelho para de receber
    unsubscribe = async (req: Request, res: Response): Promise<void> => {
        await this.pushService.unsubscribe(getAuthUser(req).id, validatePushEndpoint(req.body))
        sendSuccess(res, 200, { subscribed: false })
    }
}

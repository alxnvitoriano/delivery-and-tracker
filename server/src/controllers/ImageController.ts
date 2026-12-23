import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { ImageService } from '../services/ImageService.js'
import { sendSuccess } from '../utils/response.js'
import { validateImage, validateImageQuery } from '../validators/image.validator.js'

// Envio de fotos pelo painel (produto e logo da loja).
export class ImageController {
    constructor(private readonly imageService: ImageService) {}

    // GET /api/images/status: se o servidor aceita fotos (o painel mostra ou esconde o botão)
    status = (_req: Request, res: Response): void => {
        sendSuccess(res, 200, this.imageService.status())
    }

    // POST /api/images?storeId=: guarda a foto e devolve o endereço dela
    upload = async (req: Request, res: Response): Promise<void> => {
        const { storeId } = validateImageQuery(req.query)
        sendSuccess(res, 201, await this.imageService.upload(validateImage(req.body), storeId, getAuthUser(req)))
    }
}

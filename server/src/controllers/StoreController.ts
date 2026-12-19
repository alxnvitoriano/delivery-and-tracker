import type { Request, Response } from 'express'
import { Errors } from '../errors/AppError.js'
import { locationOf, type StoreLocationData, type StoreRepository } from '../repositories/StoreRepository.js'
import { sendSuccess } from '../utils/response.js'
import { validateStoreLocation } from '../validators/store.validator.js'

// Endereço da loja principal: ponto de partida das rotas e centro da busca de
// endereços. Transição até o painel do lojista, quando cada loja cuida do seu.
export class StoreController {
    constructor(private readonly stores: StoreRepository) {}

    // GET /api/store (público): store null enquanto o ADMIN não cadastrou
    get = async (_req: Request, res: Response): Promise<void> => {
        const store = await this.stores.findPrimary()
        sendSuccess(res, 200, { store: store && locationOf(store) })
    }

    // PUT /api/store (ADMIN)
    save = async (req: Request, res: Response): Promise<void> => {
        const data: StoreLocationData = validateStoreLocation(req.body)
        const store = await this.stores.findPrimary()
        if (!store) throw Errors.notFound('Nenhuma loja cadastrada.')
        const updated = await this.stores.updateLocation(store.id, data)
        sendSuccess(res, 200, { store: locationOf(updated) })
    }
}

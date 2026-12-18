import type { Request, Response } from 'express'
import type { StoreLocation } from '../generated/prisma/client.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import { sendSuccess } from '../utils/response.js'
import { validateStoreLocation } from '../validators/store.validator.js'

export interface PublicStoreLocation {
    address: string
    city: string
    state: string
    zip: string
    lat: number
    lng: number
}

const toPublicStore = ({ address, city, state, zip, lat, lng }: StoreLocation): PublicStoreLocation => ({
    address,
    city,
    state,
    zip,
    lat,
    lng,
})

// Endereço fixo da loja: ponto de partida das rotas e centro da busca de endereços
export class StoreController {
    constructor(private readonly store: StoreRepository) {}

    // GET /api/store (público): store null enquanto o ADMIN não cadastrou
    get = async (_req: Request, res: Response): Promise<void> => {
        const store = await this.store.find()
        sendSuccess(res, 200, { store: store && toPublicStore(store) })
    }

    // PUT /api/store (ADMIN)
    save = async (req: Request, res: Response): Promise<void> => {
        const store = await this.store.save(validateStoreLocation(req.body))
        sendSuccess(res, 200, { store: toPublicStore(store) })
    }
}

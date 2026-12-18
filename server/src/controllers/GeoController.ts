import type { Request, Response } from 'express'
import type { GeoService } from '../services/GeoService.js'
import { sendSuccess } from '../utils/response.js'
import { validateSearchQuery, validateZipParam } from '../validators/geo.validator.js'

// Busca de CEP e de endereço para os formulários (cliente e loja)
export class GeoController {
    constructor(private readonly geo: GeoService) {}

    // GET /api/geo/cep/:zip
    lookupCep = async (req: Request, res: Response): Promise<void> => {
        const address = await this.geo.lookupCep(validateZipParam(req.params.zip))
        sendSuccess(res, 200, { address })
    }

    // GET /api/geo/search?q=
    search = async (req: Request, res: Response): Promise<void> => {
        const suggestions = await this.geo.search(validateSearchQuery(req.query.q))
        sendSuccess(res, 200, { suggestions })
    }
}

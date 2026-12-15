import type { Request, Response } from 'express'
import { getAuthUser } from '../middlewares/authenticate.js'
import type { AddressService } from '../services/AddressService.js'
import type { PublicAddress } from '../types/address.js'
import { toPublicAddress } from '../utils/addressMapper.js'
import { sendSuccess } from '../utils/response.js'
import { validateAddressId, validateCreateAddress, validateUpdateAddress } from '../validators/address.validator.js'

// Todas as rotas são do próprio cliente. As que mudam algo devolvem também a
// lista inteira, porque o endereço padrão de outro item pode ter mudado.
export class AddressController {
    constructor(private readonly addressService: AddressService) {}

    // GET /api/addresses (CLIENTE)
    list = async (req: Request, res: Response): Promise<void> => {
        sendSuccess(res, 200, { addresses: await this.listFor(getAuthUser(req).id) })
    }

    // POST /api/addresses (CLIENTE)
    create = async (req: Request, res: Response): Promise<void> => {
        const userId = getAuthUser(req).id
        const address = await this.addressService.create(userId, validateCreateAddress(req.body))
        sendSuccess(res, 201, { address: toPublicAddress(address), addresses: await this.listFor(userId) })
    }

    // PATCH /api/addresses/:id (CLIENTE)
    update = async (req: Request, res: Response): Promise<void> => {
        const userId = getAuthUser(req).id
        const id = validateAddressId(req.params.id)
        const address = await this.addressService.update(userId, id, validateUpdateAddress(req.body))
        sendSuccess(res, 200, { address: toPublicAddress(address), addresses: await this.listFor(userId) })
    }

    // DELETE /api/addresses/:id (CLIENTE)
    remove = async (req: Request, res: Response): Promise<void> => {
        const userId = getAuthUser(req).id
        await this.addressService.delete(userId, validateAddressId(req.params.id))
        sendSuccess(res, 200, { addresses: await this.listFor(userId) })
    }

    private async listFor(userId: string): Promise<PublicAddress[]> {
        return (await this.addressService.list(userId)).map(toPublicAddress)
    }
}

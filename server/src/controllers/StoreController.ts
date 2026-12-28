import type { Request, Response } from 'express'
import { Errors } from '../errors/AppError.js'
import { getAuthUser } from '../middlewares/authenticate.js'
import { locationOf, type StoreLocationData } from '../repositories/StoreRepository.js'
import type { StoreService } from '../services/StoreService.js'
import { sendSuccess } from '../utils/response.js'
import { toAdminStore, toPanelStore, toShowcaseStore } from '../utils/storeMapper.js'
import {
    validateCreateStore,
    validateStoreId,
    validateStoreLocation,
    validateStoreSlug,
    validateStoreStatus,
    validateUpdateStore,
} from '../validators/store.validator.js'

export class StoreController {
    constructor(private readonly storeService: StoreService) {}

    // ---- /api/store: endereço da loja principal (transição) ----

    // GET /api/store (público): store null enquanto o endereço não foi cadastrado
    get = async (_req: Request, res: Response): Promise<void> => {
        const store = await this.storeService.getPrimary()
        sendSuccess(res, 200, { store: store && locationOf(store) })
    }

    // PUT /api/store (ADMIN)
    save = async (req: Request, res: Response): Promise<void> => {
        const data: StoreLocationData = validateStoreLocation(req.body)
        const store = await this.storeService.getPrimary()
        if (!store) throw Errors.notFound('Nenhuma loja cadastrada.')
        const updated = await this.storeService.updateLocation(store.id, data, getAuthUser(req))
        sendSuccess(res, 200, { store: locationOf(updated) })
    }

    // ---- /api/showcase: lojas da vitrine (público) ----

    // GET /api/showcase/stores: as aprovadas, abertas primeiro
    showcaseList = async (_req: Request, res: Response): Promise<void> => {
        const stores = await this.storeService.showcase()
        sendSuccess(res, 200, { stores: stores.map(toShowcaseStore) })
    }

    // GET /api/showcase/stores/:slug
    showcaseGet = async (req: Request, res: Response): Promise<void> => {
        const store = await this.storeService.showcaseBySlug(validateStoreSlug(req.params.slug))
        sendSuccess(res, 200, { store: toShowcaseStore(store) })
    }

    // GET /api/showcase/stores/:slug/partner-invite: o nome da loja para o
    // formulário de cadastro do entregador que chegou pelo link dela
    partnerInvite = async (req: Request, res: Response): Promise<void> => {
        const { slug, name } = await this.storeService.partnerInvite(validateStoreSlug(req.params.slug))
        sendSuccess(res, 200, { store: { slug, name } })
    }

    // ---- /api/stores: painel das lojas ----

    // GET /api/stores (ADMIN): cada loja com o checklist da aprovação
    list = async (_req: Request, res: Response): Promise<void> => {
        const { stores, counts } = await this.storeService.list()
        sendSuccess(res, 200, { stores: stores.map((store) => toAdminStore(store, counts.get(store.id))) })
    }

    // POST /api/stores (ADMIN): loja nova, fechada e fora da vitrine
    create = async (req: Request, res: Response): Promise<void> => {
        const store = await this.storeService.create(validateCreateStore(req.body))
        sendSuccess(res, 201, { store: toPanelStore(store) })
    }

    // GET /api/stores/:id (ADMIN ou LOJISTA da loja)
    getById = async (req: Request, res: Response): Promise<void> => {
        const store = await this.storeService.getForPanel(validateStoreId(req.params.id), getAuthUser(req))
        sendSuccess(res, 200, { store: toPanelStore(store) })
    }

    // PATCH /api/stores/:id (ADMIN ou LOJISTA da loja): nome, contato, entrega, aberta
    update = async (req: Request, res: Response): Promise<void> => {
        const id = validateStoreId(req.params.id)
        const store = await this.storeService.update(id, validateUpdateStore(req.body), getAuthUser(req))
        sendSuccess(res, 200, { store: toPanelStore(store) })
    }

    // PATCH /api/stores/:id/status (ADMIN): aprovar, recusar, suspender ou reativar
    changeStatus = async (req: Request, res: Response): Promise<void> => {
        const id = validateStoreId(req.params.id)
        const store = await this.storeService.changeStatus(id, validateStoreStatus(req.body))
        sendSuccess(res, 200, { store: toPanelStore(store) })
    }

    // PUT /api/stores/:id/location (ADMIN ou LOJISTA da loja): endereço e ponto no mapa
    updateLocation = async (req: Request, res: Response): Promise<void> => {
        const id = validateStoreId(req.params.id)
        const store = await this.storeService.updateLocation(id, validateStoreLocation(req.body), getAuthUser(req))
        sendSuccess(res, 200, { store: toPanelStore(store) })
    }
}

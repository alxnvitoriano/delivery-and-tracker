import { Errors } from '../errors/AppError.js'
import type { OptionGroupDetails, OptionGroupRepository } from '../repositories/OptionGroupRepository.js'
import type { ProductRepository } from '../repositories/ProductRepository.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { AuthUser } from '../types/auth.js'
import { assignOptionIds } from '../utils/productOptions.js'
import { STORE_NOT_FOUND_MESSAGE, managesStore, panelStoreScope } from '../utils/storeAccess.js'
import {
    OPTION_GROUP_NOT_FOUND_MESSAGE,
    OPTION_NOT_FOUND_MESSAGE,
    type CreateOptionGroupInput,
    type OptionGroupInput,
} from '../validators/optionGroup.validator.js'

export interface OptionGroupServiceDeps {
    optionGroups: OptionGroupRepository
    products: ProductRepository
    store: StoreRepository
}

// Adicionais no painel. O LOJISTA cuida dos grupos da loja dele; o ADMIN, dos de
// qualquer loja. Grupo de outra loja responde como inexistente (404).
export class OptionGroupService {
    constructor(private readonly deps: OptionGroupServiceDeps) {}

    async list(storeId: string | undefined, viewer: AuthUser): Promise<OptionGroupDetails[]> {
        return this.deps.optionGroups.listByStore(requiredStore(viewer, storeId))
    }

    async create({ storeId, options, ...input }: CreateOptionGroupInput, viewer: AuthUser): Promise<OptionGroupDetails> {
        const scoped = requiredStore(viewer, storeId)
        if (!(await this.deps.store.findById(scoped))) throw Errors.validation({ storeId: STORE_NOT_FOUND_MESSAGE })
        await this.assertProducts(input.productIds, scoped)
        return this.deps.optionGroups.create(scoped, { ...input, options: assignOptionIds(options) })
    }

    async update(id: string, { options, ...input }: OptionGroupInput, viewer: AuthUser): Promise<OptionGroupDetails> {
        const current = await this.findManaged(id, viewer)
        await this.assertProducts(input.productIds, current.storeId)
        return this.deps.optionGroups.update(id, { ...input, options: assignOptionIds(options, current.options) })
    }

    // acabou o bacon: vale na hora para todos os produtos do grupo
    async setOptionAvailability(
        id: string,
        optionId: string,
        isAvailable: boolean,
        viewer: AuthUser
    ): Promise<OptionGroupDetails> {
        await this.findManaged(id, viewer)
        const group = await this.deps.optionGroups.setOptionAvailability(id, optionId, isAvailable)
        if (!group) throw Errors.notFound(OPTION_NOT_FOUND_MESSAGE)
        return group
    }

    async delete(id: string, viewer: AuthUser): Promise<void> {
        await this.findManaged(id, viewer)
        await this.deps.optionGroups.delete(id)
    }

    private async findManaged(id: string, viewer: AuthUser): Promise<OptionGroupDetails> {
        const group = await this.deps.optionGroups.findById(id)
        if (!group || !managesStore(viewer, group.storeId)) throw Errors.notFound(OPTION_GROUP_NOT_FOUND_MESSAGE)
        return group
    }

    // o grupo só vale para produtos da loja dele
    private async assertProducts(ids: string[], storeId: string): Promise<void> {
        if (ids.length === 0) return
        const products = await this.deps.products.findManyByIds(ids)
        if (products.filter((product) => product.storeId === storeId).length !== ids.length) {
            throw Errors.validation({ productIds: 'Produto não encontrado.' })
        }
    }
}

// o ADMIN precisa dizer de qual loja; o LOJISTA só tem a dele
function requiredStore(viewer: AuthUser, storeId: string | undefined): string {
    const scoped = panelStoreScope(viewer, storeId)
    if (scoped === undefined) throw Errors.validation({ storeId: 'Informe a loja.' })
    return scoped
}

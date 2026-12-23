import { randomUUID } from 'node:crypto'
import { Errors } from '../errors/AppError.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { AuthUser } from '../types/auth.js'
import { STORE_NOT_FOUND_MESSAGE, panelStoreScope } from '../utils/storeAccess.js'
import type { ImageInput } from '../validators/image.validator.js'
import type { ImageStorage } from './ImageStorage.js'

interface ImageServiceDeps {
    stores: StoreRepository
    // null: envio de fotos desligado no servidor
    storage: ImageStorage | null
    log?: (message: string, error: unknown) => void
}

// Fotos dos produtos e logos. Só guarda o arquivo e devolve o endereço: quem liga a
// foto ao produto ou à loja é a rota de salvar de cada um. As fotos trocadas não são
// apagadas, porque os pedidos antigos guardam o endereço delas.
export class ImageService {
    private readonly stores: StoreRepository
    private readonly storage: ImageStorage | null
    private readonly log: (message: string, error: unknown) => void

    constructor({ stores, storage, log = console.error }: ImageServiceDeps) {
        this.stores = stores
        this.storage = storage
        this.log = log
    }

    status(): { enabled: boolean } {
        return { enabled: this.storage !== null }
    }

    // LOJISTA: sempre na loja dele. ADMIN: na loja informada ou, sem ela, na principal.
    async upload(image: ImageInput, storeId: string | undefined, viewer: AuthUser): Promise<{ url: string }> {
        if (!this.storage) throw Errors.imageStorageUnavailable('O envio de fotos não está ligado no servidor.')
        const scoped = panelStoreScope(viewer, storeId)
        const store = scoped ? await this.stores.findById(scoped) : await this.stores.findPrimary()
        if (!store) throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)

        try {
            const url = await this.storage.save({
                path: `stores/${store.id}/${randomUUID()}.${image.extension}`,
                contentType: image.contentType,
                data: image.data,
            })
            return { url }
        } catch (error) {
            this.log('[fotos] Falha ao guardar a foto', error)
            throw Errors.imageStorageUnavailable()
        }
    }
}

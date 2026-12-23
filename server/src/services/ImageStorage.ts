import { put } from '@vercel/blob'
import type { BlobConfig } from '../config/env.js'

export interface ImageFile {
    // caminho no armazenamento ("stores/<loja>/<uuid>.jpg")
    path: string
    contentType: string
    data: Buffer
}

// Onde as fotos ficam. Trocar de serviço (Cloudflare R2, por exemplo) é escrever
// outra classe com este contrato.
export interface ImageStorage {
    // guarda a foto e devolve o endereço público dela
    save(file: ImageFile): Promise<string>
}

const TIMEOUT_MS = 15_000
// cada foto tem um caminho único e nunca é trocada: pode ficar um ano em cache
const CACHE_SECONDS = 365 * 24 * 60 * 60

// Vercel Blob, com o armazenamento em modo público.
export class BlobImageStorage implements ImageStorage {
    constructor(private readonly credentials: BlobConfig) {}

    async save({ path, contentType, data }: ImageFile): Promise<string> {
        const blob = await put(path, data, {
            ...this.credentials,
            access: 'public',
            contentType,
            cacheControlMaxAge: CACHE_SECONDS,
            abortSignal: AbortSignal.timeout(TIMEOUT_MS),
        })
        return blob.url
    }
}

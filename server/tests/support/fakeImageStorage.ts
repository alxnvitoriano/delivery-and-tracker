import type { ImageFile, ImageStorage } from '../../src/services/ImageStorage.js'

// Armazenamento falso: guarda as fotos em memória e pode falhar quando pedido.
export class FakeImageStorage implements ImageStorage {
    readonly saved: ImageFile[] = []
    private failing = false

    willFail(): void {
        this.failing = true
    }

    async save(file: ImageFile): Promise<string> {
        if (this.failing) throw new Error('armazenamento fora do ar')
        this.saved.push(file)
        return `https://fotos.teste/${file.path}`
    }
}

import { request } from './api'

// Fotos dos produtos e logos (/api/images): lojista e ADMIN.

// enabled false: o servidor está sem o armazenamento de fotos (só vale o link)
export const getImageStatus = (signal?: AbortSignal) =>
    request<{ enabled: boolean }>('/images/status', { signal })

// Envia a foto para a pasta da loja e devolve o endereço dela. Quem liga a foto
// ao produto ou à loja é o "salvar" de cada formulário.
export const uploadImage = async (photo: Blob, storeId: string) => {
    const { url } = await request<{ url: string }>('/images', {
        method: 'POST',
        query: { storeId },
        body: photo,
    })
    return url
}

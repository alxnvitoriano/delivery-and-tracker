// Prepara no aparelho a foto que o lojista escolheu, antes de enviar: a câmera do
// celular gera arquivos de vários MB, e a vitrine mostra a foto bem menor.

// foto pronta para enviar, com o endereço local da prévia
export interface PickedPhoto {
    blob: Blob
    previewUrl: string
}

// com os formatos explícitos, o iPhone converte sozinho as fotos HEIC para JPG
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp'

const MAX_SIDE = 1200
const JPEG_QUALITY = 0.82

export const PHOTO_ERROR_MESSAGE =
    'Não foi possível abrir esta foto. Escolha outra em JPG, PNG ou WebP.'

// reduz mantendo a proporção; foto pequena fica do tamanho que está
export const fitWithin = (width: number, height: number, max = MAX_SIDE) => {
    const scale = Math.min(1, max / Math.max(width, height))
    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
    }
}

// Redesenha a foto menor, em JPG. O arquivo novo não leva os metadados do
// original, como a localização GPS que o celular grava.
export const preparePhoto = async (file: Blob): Promise<Blob> => {
    const source = URL.createObjectURL(file)
    try {
        const image = new Image()
        image.src = source
        await image.decode()

        const { width, height } = fitWithin(
            image.naturalWidth,
            image.naturalHeight
        )
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('canvas 2d indisponível')
        // o JPG não tem transparência: sem o fundo, um PNG recortado ficaria preto
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, width, height)
        context.imageSmoothingQuality = 'high'
        context.drawImage(image, 0, 0, width, height)

        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
        )
        if (!blob) throw new Error('o navegador não gerou a foto')
        return blob
    } finally {
        URL.revokeObjectURL(source)
    }
}

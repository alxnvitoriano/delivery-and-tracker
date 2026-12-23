import { Errors } from '../errors/AppError.js'
import { InputReader } from './InputReader.js'
import { ID_RULE } from './rules.js'

export interface ImageInput {
    data: Buffer
    contentType: string
    extension: string
}

interface ImageFormat {
    contentType: string
    extension: string
    matches: (data: Buffer) => boolean
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// SVG fica de fora de propósito: é um documento que pode ter script
const IMAGE_FORMATS: readonly ImageFormat[] = [
    {
        contentType: 'image/jpeg',
        extension: 'jpg',
        matches: (data) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
    },
    {
        contentType: 'image/png',
        extension: 'png',
        matches: (data) => data.subarray(0, 8).equals(PNG_SIGNATURE),
    },
    {
        contentType: 'image/webp',
        extension: 'webp',
        matches: (data) => data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP',
    },
]

export const IMAGE_CONTENT_TYPES = IMAGE_FORMATS.map((format) => format.contentType)
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024

// Corpo de POST /api/images: a foto em binário. O formato sai dos primeiros bytes
// do arquivo, não do Content-Type, que quem envia pode escrever como quiser.
export function validateImage(body: unknown): ImageInput {
    if (Buffer.isBuffer(body)) {
        const format = IMAGE_FORMATS.find(({ matches }) => matches(body))
        if (format) return { data: body, contentType: format.contentType, extension: format.extension }
    }
    throw Errors.validation({ image: 'Envie uma foto em JPG, PNG ou WebP.' })
}

// POST /api/images?storeId=: a loja da foto (o ADMIN cuida de várias)
export function validateImageQuery(query: unknown): { storeId?: string } {
    const reader = new InputReader(query, ['storeId'])
    const input = { storeId: reader.optionalString('storeId', ID_RULE) }
    reader.finish()
    return input
}

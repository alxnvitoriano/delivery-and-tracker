import type { StringRule } from './InputReader.js'

export const NAME_RULE: StringRule = { min: 2, max: 100, collapseSpaces: true }

export const PHONE_RULE: StringRule = {
    min: 8,
    max: 20,
    pattern: /^\+?[\d\s().-]+$/,
    patternMessage: 'Telefone inválido.',
}

// link de imagem: avatar do usuário, foto do produto
export const IMAGE_URL_RULE: StringRule = {
    max: 2048,
    pattern: /^https?:\/\/\S+$/i,
    patternMessage: 'Informe uma URL http(s) válida.',
}

export const AVATAR_RULE = IMAGE_URL_RULE

// uuid gerado pelo Prisma (@default(uuid()))
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// id de outro registro enviado no corpo (endereço, produto, entregador)
export const ID_RULE: StringRule = { max: 36, pattern: UUID_PATTERN, patternMessage: 'Identificador inválido.' }

// coordenadas em graus decimais (endereço e posição do entregador)
export const LATITUDE_RANGE = { min: -90, max: 90 }
export const LONGITUDE_RANGE = { min: -180, max: 180 }

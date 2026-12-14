import type { StringRule } from './InputReader.js'

export const NAME_RULE: StringRule = { min: 2, max: 100, collapseSpaces: true }

export const PHONE_RULE: StringRule = {
    min: 8,
    max: 20,
    pattern: /^\+?[\d\s().-]+$/,
    patternMessage: 'Telefone inválido.',
}

export const AVATAR_RULE: StringRule = {
    max: 2048,
    pattern: /^https?:\/\/\S+$/i,
    patternMessage: 'Informe uma URL http(s) válida.',
}

// uuid gerado pelo Prisma (@default(uuid()))
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

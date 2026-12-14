import { createHash, randomBytes } from 'node:crypto'

// Token opaco (refresh e recuperação de senha): 32 bytes aleatórios = 43 caracteres base64url.
export const OPAQUE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export const generateOpaqueToken = (): string => randomBytes(32).toString('base64url')

// Só o hash vai para o banco: um vazamento da tabela não expõe tokens utilizáveis.
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

import { createHash } from 'node:crypto'

// Chave de uma contagem na tabela RateLimitCounter: o nome do limite separa as
// contagens, e o IP ou o usuário só é guardado como SHA-256.
export const counterKey = (limit: string, subject: string): string =>
    `${limit}:${createHash('sha256').update(subject).digest('hex')}`

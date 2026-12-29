import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (value: string) => createHash('sha256').update(value).digest()

// Compara sem que o tempo da resposta revele quantos caracteres estão certos. O hash
// iguala os tamanhos, que o timingSafeEqual exige.
export const isSameSecret = (received: string, expected: string): boolean =>
    timingSafeEqual(digest(received), digest(expected))

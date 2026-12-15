import { randomInt, timingSafeEqual } from 'node:crypto'

// Código de 6 dígitos que o cliente informa ao entregador para concluir a
// entrega. Gerado com o gerador criptográfico do Node.
export const generateDeliveryCode = (): string => randomInt(0, 1_000_000).toString().padStart(6, '0')

// Comparação em tempo constante: o tempo da resposta não revela dígitos certos
export const deliveryCodeMatches = (expected: string, received: string): boolean =>
    expected.length === received.length && timingSafeEqual(Buffer.from(expected), Buffer.from(received))

// Relógio injetável: os testes controlam o tempo para verificar expirações.
export type Clock = () => Date

export const systemClock: Clock = () => new Date()

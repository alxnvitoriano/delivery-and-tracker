// Formato das respostas: sem o userId, que é sempre o de quem pede
export interface PublicAddress {
    id: string
    label: string
    address: string
    city: string
    state: string
    // só os 8 dígitos; o front formata como 39800-000
    zip: string
    isDefault: boolean
    lat: number | null
    lng: number | null
    createdAt: Date
    updatedAt: Date
}

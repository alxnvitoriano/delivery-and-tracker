import type { DeliveryPartner, StoreManager, User } from '../generated/prisma/client.js'
import type { UserRole } from '../enums/UserRole.js'

// Usuário como vem do banco, com o perfil de entregador ou de lojista quando existir.
export type UserWithProfile = User & { deliveryPartner: DeliveryPartner | null; storeManager: StoreManager | null }

// O que os middlewares anexam em req.user. O papel e a loja vêm do banco, não do token.
export interface AuthUser {
    id: string
    role: UserRole
    // a loja em que a pessoa trabalha: a do lojista ou a do entregador; null para os outros
    storeId: string | null
}

export interface PublicDeliveryProfile {
    id: string
    // a loja para a qual entrega
    storeId: string
    vehicleType: string
    isAvailable: boolean
}

// Formato seguro para respostas: sem hash de senha, tokenVersion ou dados de bloqueio.
export interface PublicUser {
    id: string
    name: string
    email: string
    role: UserRole
    isActive: boolean
    phone: string
    avatar: string
    lastLoginAt: Date | null
    createdAt: Date
    updatedAt: Date
    deliveryPartner: PublicDeliveryProfile | null
    // só do LOJISTA: a loja que ele administra
    storeManager: { storeId: string } | null
}

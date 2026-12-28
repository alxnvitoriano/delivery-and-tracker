import type { PublicUser, UserWithProfile } from '../types/auth.js'

export const toPublicUser = (user: UserWithProfile): PublicUser => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    phone: user.phone ?? '',
    avatar: user.avatar ?? '',
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    deliveryPartner: user.deliveryPartner
        ? {
              id: user.deliveryPartner.id,
              storeId: user.deliveryPartner.storeId,
              vehicleType: user.deliveryPartner.vehicleType,
              isAvailable: user.deliveryPartner.isAvailable,
              status: user.deliveryPartner.status,
              statusReason: user.deliveryPartner.statusReason,
              statusChangedAt: user.deliveryPartner.statusChangedAt,
              cpf: user.deliveryPartner.cpf,
              cnh: user.deliveryPartner.cnh,
              plate: user.deliveryPartner.plate,
          }
        : null,
    storeManager: user.storeManager ? { storeId: user.storeManager.storeId } : null,
})

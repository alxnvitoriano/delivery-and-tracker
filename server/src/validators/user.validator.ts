import { USER_ROLES, type UserRole } from '../enums/UserRole.js'
import { VEHICLE_TYPES, type VehicleType } from '../enums/VehicleType.js'
import { Errors } from '../errors/AppError.js'
import type { NewAccountInput } from './auth.validator.js'
import { InputReader } from './InputReader.js'
import { AVATAR_RULE, ID_RULE, NAME_RULE, PHONE_RULE, UUID_PATTERN } from './rules.js'

export interface ProfileInput {
    name?: string
    phone?: string
    avatar?: string
}

export interface NewDeliveryPartnerInput extends NewAccountInput {
    phone: string
    vehicleType: VehicleType
    // a loja para a qual ele entrega; ausente: a loja principal (transição)
    storeId?: string
}

// conta de lojista, criada pelo ADMIN para uma loja
export interface NewStoreManagerInput extends NewAccountInput {
    phone: string
    storeId: string
}

export interface DeliveryPartnerUpdateInput {
    name?: string
    phone?: string
    vehicleType?: VehicleType
}

export interface ListUsersQuery {
    role?: UserRole
    isActive?: boolean
    // entregadores e lojistas de uma loja
    storeId?: string
    page: number
    limit: number
}

// O próprio usuário só edita estes campos. role, email, isActive e senha são recusados.
export const validateUpdateProfile = (body: unknown): ProfileInput => {
    const fields = ['name', 'phone', 'avatar'] as const
    const reader = new InputReader(body, fields)
    reader.requireAtLeastOne(fields)
    const input: ProfileInput = {
        name: reader.optionalString('name', NAME_RULE),
        phone: reader.optionalString('phone', PHONE_RULE),
        avatar: reader.optionalString('avatar', AVATAR_RULE),
    }
    reader.finish()
    return input
}

export const validateAvailability = (body: unknown): { isAvailable: boolean } => {
    const reader = new InputReader(body, ['isAvailable'])
    const input = { isAvailable: reader.requiredBoolean('isAvailable') }
    reader.finish()
    return input
}

export const validateSetStatus = (body: unknown): { isActive: boolean } => {
    const reader = new InputReader(body, ['isActive'])
    const input = { isActive: reader.requiredBoolean('isActive') }
    reader.finish()
    return input
}

export const validateCreateDeliveryPartner = (body: unknown): NewDeliveryPartnerInput => {
    const reader = new InputReader(body, ['name', 'email', 'password', 'phone', 'vehicleType', 'storeId'])
    const input: NewDeliveryPartnerInput = {
        name: reader.requiredString('name', NAME_RULE),
        email: reader.requiredEmail('email'),
        password: reader.requiredPassword('password', { enforcePolicy: true }),
        phone: reader.requiredString('phone', PHONE_RULE),
        vehicleType: reader.requiredOneOf('vehicleType', VEHICLE_TYPES),
        storeId: reader.optionalString('storeId', ID_RULE),
    }
    reader.finish()
    return input
}

export const validateCreateStoreManager = (body: unknown): NewStoreManagerInput => {
    const reader = new InputReader(body, ['name', 'email', 'password', 'phone', 'storeId'])
    const input: NewStoreManagerInput = {
        name: reader.requiredString('name', NAME_RULE),
        email: reader.requiredEmail('email'),
        password: reader.requiredPassword('password', { enforcePolicy: true }),
        phone: reader.requiredString('phone', PHONE_RULE),
        storeId: reader.requiredString('storeId', ID_RULE),
    }
    reader.finish()
    return input
}

export const validateUpdateDeliveryPartner = (body: unknown): DeliveryPartnerUpdateInput => {
    const fields = ['name', 'phone', 'vehicleType'] as const
    const reader = new InputReader(body, fields)
    reader.requireAtLeastOne(fields)
    const input: DeliveryPartnerUpdateInput = {
        name: reader.optionalString('name', NAME_RULE),
        phone: reader.optionalString('phone', PHONE_RULE),
        vehicleType: reader.optionalOneOf('vehicleType', VEHICLE_TYPES),
    }
    reader.finish()
    return input
}

export const validateCreateAdmin = (body: unknown): NewAccountInput => {
    const reader = new InputReader(body, ['name', 'email', 'password'])
    const input: NewAccountInput = {
        name: reader.requiredString('name', NAME_RULE),
        email: reader.requiredEmail('email'),
        password: reader.requiredPassword('password', { enforcePolicy: true }),
    }
    reader.finish()
    return input
}

export const validateListUsersQuery = (query: unknown): ListUsersQuery => {
    const reader = new InputReader(query, ['role', 'isActive', 'storeId', 'page', 'limit'])
    const input: ListUsersQuery = {
        role: reader.optionalOneOf('role', USER_ROLES),
        isActive: reader.optionalBooleanString('isActive'),
        storeId: reader.optionalString('storeId', ID_RULE),
        page: reader.optionalIntegerString('page', { min: 1, max: 10_000 }) ?? 1,
        limit: reader.optionalIntegerString('limit', { min: 1, max: 100 }) ?? 20,
    }
    reader.finish()
    return input
}

// Id malformado responde 404, como um id inexistente.
export const validateUserId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound('Usuário não encontrado.')
    return id
}

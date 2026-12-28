import { Prisma, type PrismaClient } from '../generated/prisma/client.js'
import { DuplicateEmailError } from '../errors/AppError.js'
import type { PartnerStatus } from '../enums/PartnerStatus.js'
import type { UserRole } from '../enums/UserRole.js'
import type { UserWithProfile } from '../types/auth.js'
import type { NewStoreData } from './StoreRepository.js'

export interface NewDeliveryPartnerData {
    storeId: string
    vehicleType: string
    // sempre explícito: o padrão da coluna (APPROVED) é só dos cadastros antigos
    status: PartnerStatus
    cpf: string | null
    cnh: string | null
    plate: string | null
}

export interface CreateUserData {
    name: string
    email: string
    passwordHash: string
    role: UserRole
    phone?: string
    // presente só para entregadores: cria o perfil, ligado à loja, na mesma operação
    deliveryPartner?: NewDeliveryPartnerData
    // presente só para lojistas: a loja que ele administra, já existente ou criada
    // junto com a conta (inscrição pela própria loja), na mesma operação
    storeManager?: { storeId: string } | { newStore: NewStoreData }
    // cadastro público: quando e qual versão dos Termos e da Política foi aceita
    terms?: { acceptedAt: Date; version: string }
}

export interface UserListFilter {
    role?: UserRole
    isActive?: boolean
    // quem trabalha na loja: entregadores e lojistas dela
    storeId?: string
    skip: number
    take: number
}

export interface ProfileUpdate {
    name?: string
    phone?: string
    avatar?: string
}

// name e phone ficam na conta; o resto, no perfil de entregador
export interface DeliveryPartnerUpdate {
    name?: string
    phone?: string
    vehicleType?: string
    isAvailable?: boolean
    cpf?: string
    cnh?: string | null
    plate?: string | null
    status?: PartnerStatus
    statusReason?: string
    statusChangedAt?: Date
}

export interface UserRepository {
    findById(id: string): Promise<UserWithProfile | null>
    findByEmail(email: string): Promise<UserWithProfile | null>
    // lança DuplicateEmailError se o e-mail já existir
    create(data: CreateUserData): Promise<UserWithProfile>
    list(filter: UserListFilter): Promise<{ items: UserWithProfile[]; total: number }>
    updateProfile(id: string, data: ProfileUpdate): Promise<UserWithProfile>
    updateDeliveryPartner(id: string, data: DeliveryPartnerUpdate): Promise<UserWithProfile>
    setAvailability(id: string, isAvailable: boolean): Promise<UserWithProfile>
    // desativar também incrementa tokenVersion, invalidando os access tokens emitidos
    setActive(id: string, isActive: boolean): Promise<UserWithProfile>
    incrementFailedLogins(id: string): Promise<number>
    lockUntil(id: string, until: Date): Promise<void>
    recordSuccessfulLogin(id: string, at: Date): Promise<void>
    // troca o hash, incrementa tokenVersion e remove o bloqueio
    updatePassword(id: string, passwordHash: string): Promise<void>
}

const withProfile = { deliveryPartner: true, storeManager: true } as const

export class PrismaUserRepository implements UserRepository {
    constructor(private readonly prisma: PrismaClient) {}

    findById(id: string) {
        return this.prisma.user.findUnique({ where: { id }, include: withProfile })
    }

    findByEmail(email: string) {
        return this.prisma.user.findUnique({ where: { email }, include: withProfile })
    }

    async create(data: CreateUserData) {
        try {
            return await this.prisma.user.create({
                data: {
                    name: data.name,
                    email: data.email,
                    password: data.passwordHash,
                    role: data.role,
                    phone: data.phone ?? '',
                    termsAcceptedAt: data.terms?.acceptedAt ?? null,
                    termsVersion: data.terms?.version ?? null,
                    deliveryPartner: data.deliveryPartner
                        ? { create: data.deliveryPartner }
                        : undefined,
                    storeManager: !data.storeManager
                        ? undefined
                        : 'newStore' in data.storeManager
                          ? { create: { store: { create: data.storeManager.newStore } } }
                          : { create: { storeId: data.storeManager.storeId } },
                },
                include: withProfile,
            })
        } catch (error) {
            // o link (slug) da loja nova também é único: essa disputa rara não é e-mail repetido
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === 'P2002' &&
                !JSON.stringify(error.meta ?? {}).includes('slug')
            ) {
                throw new DuplicateEmailError()
            }
            throw error
        }
    }

    async list({ role, isActive, storeId, skip, take }: UserListFilter) {
        const where: Prisma.UserWhereInput = { role, isActive }
        if (storeId !== undefined) where.OR = [{ deliveryPartner: { storeId } }, { storeManager: { storeId } }]
        const [items, total] = await Promise.all([
            this.prisma.user.findMany({ where, include: withProfile, orderBy: { createdAt: 'desc' }, skip, take }),
            this.prisma.user.count({ where }),
        ])
        return { items, total }
    }

    updateProfile(id: string, data: ProfileUpdate) {
        return this.prisma.user.update({ where: { id }, data, include: withProfile })
    }

    updateDeliveryPartner(id: string, { name, phone, ...profile }: DeliveryPartnerUpdate) {
        return this.prisma.user.update({
            where: { id },
            data: { name, phone, deliveryPartner: { update: profile } },
            include: withProfile,
        })
    }

    setAvailability(id: string, isAvailable: boolean) {
        return this.prisma.user.update({
            where: { id },
            data: { deliveryPartner: { update: { isAvailable } } },
            include: withProfile,
        })
    }

    setActive(id: string, isActive: boolean) {
        return this.prisma.user.update({
            where: { id },
            data: isActive ? { isActive } : { isActive, tokenVersion: { increment: 1 } },
            include: withProfile,
        })
    }

    async incrementFailedLogins(id: string) {
        const user = await this.prisma.user.update({
            where: { id },
            data: { failedLoginAttempts: { increment: 1 } },
            select: { failedLoginAttempts: true },
        })
        return user.failedLoginAttempts
    }

    async lockUntil(id: string, until: Date) {
        await this.prisma.user.update({ where: { id }, data: { lockedUntil: until, failedLoginAttempts: 0 } })
    }

    async recordSuccessfulLogin(id: string, at: Date) {
        await this.prisma.user.update({
            where: { id },
            data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: at },
        })
    }

    async updatePassword(id: string, passwordHash: string) {
        await this.prisma.user.update({
            where: { id },
            data: {
                password: passwordHash,
                tokenVersion: { increment: 1 },
                failedLoginAttempts: 0,
                lockedUntil: null,
            },
        })
    }
}

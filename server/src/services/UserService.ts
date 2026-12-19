import type { AuthConfig } from '../config/env.js'
import { UserRole } from '../enums/UserRole.js'
import { DuplicateEmailError, Errors } from '../errors/AppError.js'
import type { RefreshTokenRepository } from '../repositories/RefreshTokenRepository.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { CreateUserData, UserRepository } from '../repositories/UserRepository.js'
import type { AuthUser, UserWithProfile } from '../types/auth.js'
import type { Clock } from '../utils/clock.js'
import { hashPassword } from '../utils/password.js'
import type { NewAccountInput } from '../validators/auth.validator.js'
import type {
    DeliveryPartnerUpdateInput,
    ListUsersQuery,
    NewDeliveryPartnerInput,
    ProfileInput,
} from '../validators/user.validator.js'

export interface UserServiceDeps {
    users: UserRepository
    refreshTokens: RefreshTokenRepository
    stores: StoreRepository
    auth: AuthConfig
    clock: Clock
}

export interface UserPage {
    items: UserWithProfile[]
    total: number
    page: number
    limit: number
}

// Regras de gerenciamento de usuários. O papel de cada conta é decidido aqui,
// pelo método chamado, e nunca lido da entrada do cliente.
export class UserService {
    constructor(private readonly deps: UserServiceDeps) {}

    // cadastro público
    registerCustomer(input: NewAccountInput): Promise<UserWithProfile> {
        return this.createAccount(input, UserRole.CLIENTE)
    }

    // só ADMIN (rota protegida). Sem loja informada, entrega para a loja
    // principal (transição até o painel do lojista).
    async createDeliveryPartner({ storeId, ...input }: NewDeliveryPartnerInput): Promise<UserWithProfile> {
        const { stores } = this.deps
        const store = storeId ? await stores.findById(storeId) : await stores.findPrimary()
        if (!store) throw Errors.validation({ storeId: 'Loja não encontrada.' })
        return this.createAccount(input, UserRole.ENTREGADOR, { vehicleType: input.vehicleType, storeId: store.id })
    }

    // só ADMIN (rota protegida) ou o script npm run create-admin
    createAdmin(input: NewAccountInput): Promise<UserWithProfile> {
        return this.createAccount(input, UserRole.ADMIN)
    }

    async getById(id: string): Promise<UserWithProfile> {
        const user = await this.deps.users.findById(id)
        if (!user) throw Errors.notFound('Usuário não encontrado.')
        return user
    }

    async list({ role, isActive, page, limit }: ListUsersQuery): Promise<UserPage> {
        const { items, total } = await this.deps.users.list({ role, isActive, skip: (page - 1) * limit, take: limit })
        return { items, total, page, limit }
    }

    async updateOwnProfile(userId: string, input: ProfileInput): Promise<UserWithProfile> {
        await this.getById(userId)
        return this.deps.users.updateProfile(userId, input)
    }

    async setOwnAvailability(userId: string, isAvailable: boolean): Promise<UserWithProfile> {
        const user = await this.getById(userId)
        if (user.role !== UserRole.ENTREGADOR || !user.deliveryPartner) throw Errors.forbidden()
        return this.deps.users.setAvailability(userId, isAvailable)
    }

    async updateDeliveryPartner(id: string, input: DeliveryPartnerUpdateInput): Promise<UserWithProfile> {
        const user = await this.deps.users.findById(id)
        if (!user || user.role !== UserRole.ENTREGADOR) throw Errors.notFound('Entregador não encontrado.')
        return this.deps.users.updateDeliveryPartner(id, input)
    }

    async setActive(actor: AuthUser, targetId: string, isActive: boolean): Promise<UserWithProfile> {
        if (actor.id === targetId && !isActive) {
            throw Errors.invalidOperation('Você não pode desativar a própria conta.')
        }
        await this.getById(targetId)

        const updated = await this.deps.users.setActive(targetId, isActive)
        if (!isActive) {
            // encerra todas as sessões: refresh tokens revogados e access tokens
            // invalidados pelo tokenVersion incrementado no repositório
            await this.deps.refreshTokens.revokeAllForUser(targetId, this.deps.clock())
        }
        return updated
    }

    private async createAccount(
        input: NewAccountInput,
        role: UserRole,
        deliveryPartner?: CreateUserData['deliveryPartner']
    ): Promise<UserWithProfile> {
        const { users, auth } = this.deps
        if (await users.findByEmail(input.email)) throw Errors.emailAlreadyRegistered()

        const passwordHash = await hashPassword(input.password, auth.bcryptRounds)
        try {
            return await users.create({
                name: input.name,
                email: input.email,
                passwordHash,
                role,
                phone: input.phone,
                deliveryPartner,
            })
        } catch (error) {
            if (error instanceof DuplicateEmailError) throw Errors.emailAlreadyRegistered()
            throw error
        }
    }
}

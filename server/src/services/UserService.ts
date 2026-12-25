import type { AuthConfig } from '../config/env.js'
import { StoreStatus } from '../enums/StoreStatus.js'
import { UserRole } from '../enums/UserRole.js'
import { DuplicateEmailError, Errors } from '../errors/AppError.js'
import type { RefreshTokenRepository } from '../repositories/RefreshTokenRepository.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { CreateUserData, UserRepository } from '../repositories/UserRepository.js'
import type { AuthUser, UserWithProfile } from '../types/auth.js'
import type { Clock } from '../utils/clock.js'
import { hashPassword } from '../utils/password.js'
import { managesStore, panelStoreScope } from '../utils/storeAccess.js'
import { freeSlug } from './StoreService.js'
import type { Store } from '../generated/prisma/client.js'
import type { NewAccountInput } from '../validators/auth.validator.js'
import type { StoreSignupInput } from '../validators/store.validator.js'
import type {
    DeliveryPartnerUpdateInput,
    ListUsersQuery,
    NewDeliveryPartnerInput,
    NewStoreManagerInput,
    ProfileInput,
} from '../validators/user.validator.js'

const USER_NOT_FOUND_MESSAGE = 'Usuário não encontrado.'
const PARTNER_NOT_FOUND_MESSAGE = 'Entregador não encontrado.'
// taxa de entrega inicial da loja inscrita; o lojista muda em "Minha loja"
const SIGNUP_DELIVERY_FEE_CENTS = 499
// a data da versão em vigor dos Termos de Uso e da Política de Privacidade (a
// mesma "Última atualização" das páginas /termos e /privacidade do front).
// Mudou o texto: mude aqui também.
export const TERMS_VERSION = '2026-12-25'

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
// pelo método chamado, e nunca lido da entrada do cliente. O ADMIN cuida de
// todas as contas; o LOJISTA, só dos entregadores da loja dele.
export class UserService {
    constructor(private readonly deps: UserServiceDeps) {}

    // cadastro público
    registerCustomer(input: NewAccountInput): Promise<UserWithProfile> {
        return this.createAccount(input, UserRole.CLIENTE, { terms: this.termsAccepted() })
    }

    // inscrição pública de uma loja: a loja (fechada, esperando a aprovação) e o
    // login do dono nascem juntos, numa operação só. E-mail repetido não deixa
    // loja sem dono.
    async registerStoreOwner({ store, owner }: StoreSignupInput): Promise<{ user: UserWithProfile; store: Store }> {
        const user = await this.createAccount(owner, UserRole.LOJISTA, {
            terms: this.termsAccepted(),
            storeManager: {
                newStore: {
                    slug: await freeSlug(this.deps.stores, store.name),
                    name: store.name,
                    category: store.category,
                    description: '',
                    phone: store.phone,
                    status: StoreStatus.PENDING,
                    isOpen: false,
                    deliveryFeeCents: SIGNUP_DELIVERY_FEE_CENTS,
                    freeDeliveryAboveCents: null,
                    minOrderCents: 0,
                },
            },
        })
        const created = user.storeManager ? await this.deps.stores.findById(user.storeManager.storeId) : null
        if (!created) throw new Error(`A loja do lojista ${user.id} não foi criada`)
        return { user, store: created }
    }

    // LOJISTA: sempre na loja dele. ADMIN: na loja informada ou, sem ela, na
    // loja principal.
    async createDeliveryPartner(
        { storeId, ...input }: NewDeliveryPartnerInput,
        viewer: AuthUser
    ): Promise<UserWithProfile> {
        const { stores } = this.deps
        const scoped = panelStoreScope(viewer, storeId)
        const store = scoped ? await stores.findById(scoped) : await stores.findPrimary()
        if (!store) throw Errors.validation({ storeId: 'Loja não encontrada.' })
        return this.createAccount(input, UserRole.ENTREGADOR, {
            deliveryPartner: { vehicleType: input.vehicleType, storeId: store.id },
        })
    }

    // só ADMIN (rota protegida): login de dono ou atendente de uma loja
    async createStoreManager({ storeId, ...input }: NewStoreManagerInput): Promise<UserWithProfile> {
        const store = await this.deps.stores.findById(storeId)
        if (!store) throw Errors.validation({ storeId: 'Loja não encontrada.' })
        return this.createAccount(input, UserRole.LOJISTA, { storeManager: { storeId: store.id } })
    }

    // só ADMIN (rota protegida) ou o script npm run create-admin
    createAdmin(input: NewAccountInput): Promise<UserWithProfile> {
        return this.createAccount(input, UserRole.ADMIN)
    }

    async getById(id: string): Promise<UserWithProfile> {
        const user = await this.deps.users.findById(id)
        if (!user) throw Errors.notFound(USER_NOT_FOUND_MESSAGE)
        return user
    }

    // ADMIN: qualquer conta (de uma loja, com storeId). LOJISTA: só os
    // entregadores da loja dele.
    async list({ role, isActive, storeId, page, limit }: ListUsersQuery, viewer: AuthUser): Promise<UserPage> {
        let filter = { role, storeId }
        if (viewer.role === UserRole.LOJISTA) {
            if (role !== undefined && role !== UserRole.ENTREGADOR) throw Errors.forbidden()
            filter = { role: UserRole.ENTREGADOR, storeId: panelStoreScope(viewer, storeId) }
        }
        const { items, total } = await this.deps.users.list({
            ...filter,
            isActive,
            skip: (page - 1) * limit,
            take: limit,
        })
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

    // entregador de outra loja responde como inexistente
    async updateDeliveryPartner(
        id: string,
        input: DeliveryPartnerUpdateInput,
        viewer: AuthUser
    ): Promise<UserWithProfile> {
        const user = await this.deps.users.findById(id)
        const profile = user?.role === UserRole.ENTREGADOR ? user.deliveryPartner : null
        if (!profile || !managesStore(viewer, profile.storeId)) throw Errors.notFound(PARTNER_NOT_FOUND_MESSAGE)
        return this.deps.users.updateDeliveryPartner(id, input)
    }

    // ADMIN: qualquer conta, menos a própria. LOJISTA: só os entregadores da loja
    // dele; as outras contas respondem como inexistentes.
    async setActive(actor: AuthUser, targetId: string, isActive: boolean): Promise<UserWithProfile> {
        if (actor.id === targetId && !isActive) {
            throw Errors.invalidOperation('Você não pode desativar a própria conta.')
        }
        const target = await this.getById(targetId)
        if (isActive && target.deletedAt) {
            throw Errors.invalidOperation('Esta conta foi excluída a pedido do titular e não pode ser reativada.')
        }
        if (actor.role !== UserRole.ADMIN) {
            const profile = target.role === UserRole.ENTREGADOR ? target.deliveryPartner : null
            if (!profile || !managesStore(actor, profile.storeId)) throw Errors.notFound(USER_NOT_FOUND_MESSAGE)
        }

        const updated = await this.deps.users.setActive(targetId, isActive)
        if (!isActive) {
            // encerra todas as sessões: refresh tokens revogados e access tokens
            // invalidados pelo tokenVersion incrementado no repositório
            await this.deps.refreshTokens.revokeAllForUser(targetId, this.deps.clock())
        }
        return updated
    }

    // o cadastro público só passa da validação com a caixa de aceite marcada
    private termsAccepted(): CreateUserData['terms'] {
        return { acceptedAt: this.deps.clock(), version: TERMS_VERSION }
    }

    private async createAccount(
        input: NewAccountInput,
        role: UserRole,
        profile: Pick<CreateUserData, 'deliveryPartner' | 'storeManager' | 'terms'> = {}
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
                ...profile,
            })
        } catch (error) {
            if (error instanceof DuplicateEmailError) throw Errors.emailAlreadyRegistered()
            throw error
        }
    }
}

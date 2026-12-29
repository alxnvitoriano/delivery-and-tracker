import { randomUUID } from 'node:crypto'
import { OFFLINE_PAYMENT_METHODS, OrderStatus, PaymentMethod, PaymentStatus } from '../../src/enums/OrderStatus.js'
import { PartnerStatus } from '../../src/enums/PartnerStatus.js'
import { PaymentAccountStatus } from '../../src/enums/PaymentAccountStatus.js'
import { StoreStatus } from '../../src/enums/StoreStatus.js'
import { UserRole } from '../../src/enums/UserRole.js'
import { DuplicateEmailError, OrderItemChangedError } from '../../src/errors/AppError.js'
import type {
    Address,
    DeliveryPartner,
    StoreManager,
    Order,
    OrderStatusEvent,
    PasswordResetToken,
    Payment,
    PaymentAccount,
    Product,
    RefreshToken,
    Review,
    Store,
    User,
} from '../../src/generated/prisma/client.js'
import {
    ERASED_ADDRESS,
    ERASED_NAME,
    erasedEmail,
    type AccountErasure,
    type AccountRepository,
} from '../../src/repositories/AccountRepository.js'
import type { AddressData, AddressRepository, AddressUpdate } from '../../src/repositories/AddressRepository.js'
import type { Repositories } from '../../src/repositories/index.js'
import type { RateLimitHit, RateLimitRepository } from '../../src/repositories/RateLimitRepository.js'
import type {
    NewStoreData,
    StoreLocationData,
    StoreRepository,
    StoreSettingsUpdate,
    StoreStatusChange,
} from '../../src/repositories/StoreRepository.js'
import type {
    NewOrderData,
    NewOrderItem,
    OrderDetails,
    OrderListFilter,
    OrderRepository,
    PartnerLocation,
    PaymentCheckFilter,
    PaymentUpdate,
    RevenueFilter,
    StoreFees,
    StatusChange,
} from '../../src/repositories/OrderRepository.js'
import type {
    ConnectedAccountData,
    PaymentAccountRepository,
    PaymentAccountTokens,
} from '../../src/repositories/PaymentAccountRepository.js'
import type {
    NewPasswordResetToken,
    PasswordResetTokenRepository,
} from '../../src/repositories/PasswordResetTokenRepository.js'
import type {
    OptionGroupData,
    OptionGroupDetails,
    OptionGroupRepository,
} from '../../src/repositories/OptionGroupRepository.js'
import type {
    CreateProductData,
    ProductDetails,
    ProductListFilter,
    ProductRepository,
    ProductUpdate,
} from '../../src/repositories/ProductRepository.js'
import {
    MAX_PUSH_DEVICES_PER_USER,
    type PushSubscriptionData,
    type PushSubscriptionRepository,
    type StoredPushSubscription,
} from '../../src/repositories/PushSubscriptionRepository.js'
import type { NewRefreshToken, RefreshTokenRepository } from '../../src/repositories/RefreshTokenRepository.js'
import type {
    NewReviewData,
    RatingSummary,
    ReviewDetails,
    ReviewListFilter,
    ReviewRepository,
} from '../../src/repositories/ReviewRepository.js'
import type {
    CreateUserData,
    DeliveryPartnerUpdate,
    ProfileUpdate,
    UserListFilter,
    UserRepository,
} from '../../src/repositories/UserRepository.js'
import type { UserWithProfile } from '../../src/types/auth.js'
import { currentUnitPrice } from '../../src/utils/productOptions.js'
import { businessDay, type DailyRevenue, type DayRange, type RevenueSum } from '../../src/utils/revenuePeriods.js'

// Implementações em memória das mesmas interfaces usadas com o Prisma.
// Seguem a semântica do banco (e-mail único, updates condicionais) para que
// os testes exercitem as regras de negócio sem depender da Neon.

export class InMemoryUserRepository implements UserRepository {
    private readonly users = new Map<string, User>()
    private readonly profiles = new Map<string, DeliveryPartner>()
    private readonly managers = new Map<string, StoreManager>()

    // a inscrição de uma loja cria a loja junto com o login do dono
    constructor(private readonly stores?: InMemoryStoreRepository) {}

    async findById(id: string) {
        const user = this.users.get(id)
        return user ? this.withProfile(user) : null
    }

    async findByEmail(email: string) {
        const user = [...this.users.values()].find((candidate) => candidate.email === email)
        return user ? this.withProfile(user) : null
    }

    async create(data: CreateUserData) {
        if ([...this.users.values()].some((user) => user.email === data.email)) throw new DuplicateEmailError()
        // como o create aninhado do Prisma: a loja só existe se a conta também existir
        let managedStoreId: string | null = null
        if (data.storeManager) {
            if ('newStore' in data.storeManager) {
                if (!this.stores) throw new Error('InMemoryUserRepository sem lojas: passe o repositório de lojas')
                managedStoreId = this.stores.add(data.storeManager.newStore).id
            } else {
                managedStoreId = data.storeManager.storeId
            }
        }

        const now = new Date()
        const user: User = {
            id: randomUUID(),
            name: data.name,
            email: data.email,
            password: data.passwordHash,
            role: data.role,
            isActive: true,
            phone: data.phone ?? '',
            avatar: '',
            tokenVersion: 0,
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: null,
            termsAcceptedAt: data.terms?.acceptedAt ?? null,
            termsVersion: data.terms?.version ?? null,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
        }
        this.users.set(user.id, user)
        if (data.deliveryPartner) {
            this.profiles.set(user.id, {
                id: randomUUID(),
                userId: user.id,
                ...data.deliveryPartner,
                statusReason: '',
                statusChangedAt: null,
                isAvailable: false,
                createdAt: now,
                updatedAt: now,
            })
        }
        if (managedStoreId !== null) {
            this.managers.set(user.id, {
                id: randomUUID(),
                userId: user.id,
                storeId: managedStoreId,
                createdAt: now,
            })
        }
        return this.withProfile(user)
    }

    async list({ role, isActive, storeId, skip, take }: UserListFilter) {
        const worksAt = (user: User): boolean =>
            this.profiles.get(user.id)?.storeId === storeId || this.managers.get(user.id)?.storeId === storeId
        const matches = [...this.users.values()]
            .filter(
                (user) =>
                    (role === undefined || user.role === role) &&
                    (isActive === undefined || user.isActive === isActive) &&
                    (storeId === undefined || worksAt(user))
            )
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        return { items: matches.slice(skip, skip + take).map((user) => this.withProfile(user)), total: matches.length }
    }

    async updateProfile(id: string, data: ProfileUpdate) {
        return this.update(id, definedOnly(data))
    }

    async updateDeliveryPartner(id: string, { name, phone, ...profile }: DeliveryPartnerUpdate) {
        this.updateProfileRecord(id, definedOnly(profile))
        return this.update(id, definedOnly({ name, phone }))
    }

    async setAvailability(id: string, isAvailable: boolean) {
        this.updateProfileRecord(id, { isAvailable })
        return this.withProfile(this.get(id))
    }

    async setActive(id: string, isActive: boolean) {
        const user = this.get(id)
        return this.update(id, { isActive, tokenVersion: isActive ? user.tokenVersion : user.tokenVersion + 1 })
    }

    async incrementFailedLogins(id: string) {
        const attempts = this.get(id).failedLoginAttempts + 1
        this.update(id, { failedLoginAttempts: attempts })
        return attempts
    }

    async lockUntil(id: string, until: Date) {
        this.update(id, { lockedUntil: until, failedLoginAttempts: 0 })
    }

    async recordSuccessfulLogin(id: string, at: Date) {
        this.update(id, { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: at })
    }

    async updatePassword(id: string, passwordHash: string) {
        const user = this.get(id)
        this.update(id, {
            password: passwordHash,
            tokenVersion: user.tokenVersion + 1,
            failedLoginAttempts: 0,
            lockedUntil: null,
        })
    }

    // Só para testes: simula uma troca de papel feita direto no banco
    // (de propósito, nenhuma rota permite trocar o papel de um usuário).
    forceRoleForTest(id: string, role: UserRole): void {
        this.update(id, { role })
    }

    // Para o repositório de pedidos em memória, que junta cliente e entregador
    // ao pedido (no banco, um join)
    snapshot(id: string): User {
        return { ...this.get(id) }
    }

    // entregadores aprovados e com a conta ativa, por loja (o checklist da aprovação)
    activePartnersByStore(): Map<string, number> {
        const counts = new Map<string, number>()
        for (const profile of this.profiles.values()) {
            if (profile.status !== PartnerStatus.APPROVED || !this.get(profile.userId).isActive) continue
            counts.set(profile.storeId, (counts.get(profile.storeId) ?? 0) + 1)
        }
        return counts
    }

    partnerByProfileId(profileId: string): { profile: DeliveryPartner; user: User } | null {
        const profile = [...this.profiles.values()].find((candidate) => candidate.id === profileId)
        return profile ? { profile: { ...profile }, user: { ...this.get(profile.userId) } } : null
    }

    private get(id: string): User {
        const user = this.users.get(id)
        if (!user) throw new Error(`Usuário ${id} não existe`)
        return user
    }

    // a parte da conta na exclusão (InMemoryAccountRepository)
    erase({ userId, passwordHash, at }: AccountErasure): void {
        const user = this.get(userId)
        this.update(userId, {
            name: ERASED_NAME,
            email: erasedEmail(userId),
            password: passwordHash,
            phone: '',
            avatar: '',
            isActive: false,
            tokenVersion: user.tokenVersion + 1,
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: null,
            deletedAt: at,
        })
    }

    private update(id: string, changes: Partial<User>): UserWithProfile {
        const user: User = { ...this.get(id), ...changes, updatedAt: new Date() }
        this.users.set(id, user)
        return this.withProfile(user)
    }

    private updateProfileRecord(userId: string, changes: Partial<DeliveryPartner>): void {
        const profile = this.profiles.get(userId)
        if (!profile) throw new Error(`Usuário ${userId} não tem perfil de entregador`)
        this.profiles.set(userId, { ...profile, ...changes, updatedAt: new Date() })
    }

    private withProfile(user: User): UserWithProfile {
        const profile = this.profiles.get(user.id)
        const manager = this.managers.get(user.id)
        return { ...user, deliveryPartner: profile ? { ...profile } : null, storeManager: manager ? { ...manager } : null }
    }
}

export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
    readonly tokens = new Map<string, RefreshToken>()

    async create(data: NewRefreshToken) {
        return this.insert(randomUUID(), data)
    }

    async findByHash(tokenHash: string) {
        const token = [...this.tokens.values()].find((candidate) => candidate.tokenHash === tokenHash)
        return token ? { ...token } : null
    }

    async rotate(currentId: string, next: NewRefreshToken, now: Date) {
        const current = this.tokens.get(currentId)
        if (!current || current.revokedAt) return null
        const nextId = randomUUID()
        this.tokens.set(currentId, { ...current, revokedAt: now, replacedById: nextId })
        return this.insert(nextId, next)
    }

    async revokeFamily(familyId: string, now: Date) {
        this.revokeWhere((token) => token.familyId === familyId, now)
    }

    async revokeAllForUser(userId: string, now: Date) {
        this.revokeWhere((token) => token.userId === userId, now)
    }

    private revokeWhere(predicate: (token: RefreshToken) => boolean, now: Date): void {
        for (const token of this.tokens.values()) {
            if (predicate(token) && !token.revokedAt) this.tokens.set(token.id, { ...token, revokedAt: now })
        }
    }

    private insert(id: string, data: NewRefreshToken): RefreshToken {
        const token: RefreshToken = { id, ...data, revokedAt: null, replacedById: null, createdAt: new Date() }
        this.tokens.set(id, token)
        return { ...token }
    }
}

export class InMemoryPasswordResetTokenRepository implements PasswordResetTokenRepository {
    readonly tokens = new Map<string, PasswordResetToken>()

    async create(data: NewPasswordResetToken) {
        const token: PasswordResetToken = { id: randomUUID(), ...data, usedAt: null, createdAt: new Date() }
        this.tokens.set(token.id, token)
        return { ...token }
    }

    async findByHash(tokenHash: string) {
        const token = [...this.tokens.values()].find((candidate) => candidate.tokenHash === tokenHash)
        return token ? { ...token } : null
    }

    async markUsed(id: string, now: Date) {
        const token = this.tokens.get(id)
        if (!token || token.usedAt) return false
        this.tokens.set(id, { ...token, usedAt: now })
        return true
    }

    async invalidateAllForUser(userId: string, now: Date) {
        for (const token of this.tokens.values()) {
            if (token.userId === userId && !token.usedAt) this.tokens.set(token.id, { ...token, usedAt: now })
        }
    }
}

export class InMemoryOptionGroupRepository implements OptionGroupRepository {
    // products: os ids dos produtos ligados ao grupo, como a tabela de ligação
    private readonly groups = new Map<string, OptionGroupDetails>()
    private lastCreatedAt = 0

    async listByStore(storeId: string) {
        return this.sorted().filter((group) => group.storeId === storeId)
    }

    async findById(id: string) {
        return this.groups.get(id) ?? null
    }

    async create(storeId: string, data: OptionGroupData) {
        this.lastCreatedAt = Math.max(Date.now(), this.lastCreatedAt + 1)
        return this.save(randomUUID(), storeId, new Date(this.lastCreatedAt), data)
    }

    async update(id: string, data: OptionGroupData) {
        const current = this.groups.get(id)
        if (!current) throw new Error(`Grupo ${id} não existe`)
        return this.save(id, current.storeId, current.createdAt, data)
    }

    async setOptionAvailability(id: string, optionId: string, isAvailable: boolean) {
        const current = this.groups.get(id)
        if (!current?.options.some((option) => option.id === optionId)) return null
        const options = current.options.map((option) => (option.id === optionId ? { ...option, isAvailable } : option))
        this.groups.set(id, { ...current, options })
        return this.groups.get(id) ?? null
    }

    async delete(id: string) {
        this.groups.delete(id)
    }

    // os grupos de um produto, sem a lista de produtos (como no include do banco)
    ofProduct(productId: string): ProductDetails['optionGroups'] {
        return this.sorted()
            .filter((group) => group.products.some((product) => product.id === productId))
            .map(({ products: _products, ...group }) => group)
    }

    setOfProduct(productId: string, groupIds: string[]): void {
        for (const group of this.groups.values()) {
            const others = group.products.filter((product) => product.id !== productId)
            const products = groupIds.includes(group.id) ? [...others, { id: productId }] : others
            this.groups.set(group.id, { ...group, products })
        }
    }

    // obrigatórios primeiro, depois na ordem de criação
    private sorted(): OptionGroupDetails[] {
        return [...this.groups.values()].sort(
            (a, b) => b.minChoices - a.minChoices || a.createdAt.getTime() - b.createdAt.getTime()
        )
    }

    // com os CHECKs da migration 20261226120000_product_options
    private save(id: string, storeId: string, createdAt: Date, data: OptionGroupData): OptionGroupDetails {
        const { options, productIds, ...fields } = data
        if (fields.minChoices < 0 || fields.maxChoices < 1 || fields.minChoices > fields.maxChoices) {
            throw new Error('CHECK OptionGroup_choices_range')
        }
        if (options.some((option) => option.priceCents < 0)) throw new Error('CHECK Option_priceCents_not_negative')
        const group: OptionGroupDetails = {
            id,
            storeId,
            ...fields,
            createdAt,
            updatedAt: new Date(),
            options: options.map((option, position) => ({ ...option, groupId: id, position })),
            products: productIds.map((productId) => ({ id: productId })),
        }
        this.groups.set(id, group)
        return group
    }
}

export class InMemoryProductRepository implements ProductRepository {
    private readonly products = new Map<string, Product>()
    private lastCreatedAt = 0

    constructor(
        private readonly stores: InMemoryStoreRepository,
        private readonly optionGroups: InMemoryOptionGroupRepository
    ) {}

    // produtos à venda (ativos), por loja
    activeByStore(): Map<string, number> {
        const counts = new Map<string, number>()
        for (const product of this.products.values()) {
            if (product.isActive) counts.set(product.storeId, (counts.get(product.storeId) ?? 0) + 1)
        }
        return counts
    }

    async create({ optionGroupIds = [], ...data }: CreateProductData) {
        // datas sempre crescentes: a ordem "newest" fica previsível nos testes
        this.lastCreatedAt = Math.max(Date.now(), this.lastCreatedAt + 1)
        const now = new Date(this.lastCreatedAt)
        // como a chave estrangeira do banco
        if (!this.stores.snapshot(data.storeId)) throw new Error('FOREIGN KEY Product_storeId_fkey')
        const product: Product = { id: randomUUID(), ...data, rating: 0, reviewCount: 0, createdAt: now, updatedAt: now }
        assertProductChecks(product)
        this.products.set(product.id, product)
        this.optionGroups.setOfProduct(product.id, optionGroupIds)
        return this.details(product)
    }

    async findById(id: string) {
        const product = this.products.get(id)
        return product ? this.details(product) : null
    }

    async findManyByIds(ids: string[]) {
        return ids.flatMap((id) => {
            const product = this.products.get(id)
            return product ? [this.details(product)] : []
        })
    }

    async list({ sort, skip, take, ...filter }: ProductListFilter) {
        const matches = [...this.products.values()]
            .filter((product) => matchesFilter(product, filter, this.stores.snapshot(product.storeId)?.category ?? ''))
            // fora do ADMIN, só lojas da vitrine
            .filter((product) => filter.includeHidden || this.stores.snapshot(product.storeId)?.status === StoreStatus.ACTIVE)
            .sort(PRODUCT_COMPARATORS[sort])
        return { items: matches.slice(skip, skip + take).map((product) => this.details(product)), total: matches.length }
    }

    async update(id: string, { optionGroupIds, ...data }: ProductUpdate) {
        const current = this.products.get(id)
        if (!current) throw new Error(`Produto ${id} não existe`)
        const product: Product = { ...current, ...definedOnly(data), updatedAt: new Date() }
        assertProductChecks(product)
        this.products.set(id, product)
        if (optionGroupIds) this.optionGroups.setOfProduct(id, optionGroupIds)
        return this.details(product)
    }

    async count() {
        return this.products.size
    }

    private details(product: Product): ProductDetails {
        return { ...product, optionGroups: this.optionGroups.ofProduct(product.id) }
    }

    // para os testes ajustarem campos que a API não altera (ex.: nota)
    set(id: string, changes: Partial<Product>): void {
        const current = this.products.get(id)
        if (!current) throw new Error(`Produto ${id} não existe`)
        this.products.set(id, { ...current, ...changes })
    }
}

export class InMemoryAddressRepository implements AddressRepository {
    private readonly addresses = new Map<string, Address>()
    private lastCreatedAt = 0

    deleteAllOfUser(userId: string): void {
        for (const address of this.ofUser(userId)) this.addresses.delete(address.id)
    }

    async listByUser(userId: string) {
        return this.ofUser(userId).sort(byAddressListOrder)
    }

    async findOwned(id: string, userId: string) {
        const address = this.addresses.get(id)
        return address && address.userId === userId ? { ...address } : null
    }

    async create(userId: string, data: AddressData, { isDefault, limit }: { isDefault: boolean; limit: number }) {
        const owned = this.ofUser(userId)
        if (owned.length >= limit) return null

        const makeDefault = isDefault || owned.length === 0
        if (makeDefault) this.clearDefault(userId)
        // datas sempre crescentes: "o mais recente" fica previsível nos testes
        this.lastCreatedAt = Math.max(Date.now(), this.lastCreatedAt + 1)
        const now = new Date(this.lastCreatedAt)
        const address: Address = { id: randomUUID(), userId, ...data, isDefault: makeDefault, createdAt: now, updatedAt: now }
        assertAddressChecks(address)
        this.addresses.set(address.id, address)
        return { ...address }
    }

    async update(id: string, userId: string, data: AddressUpdate, makeDefault: boolean) {
        const current = this.addresses.get(id)
        if (!current || current.userId !== userId) return null

        if (makeDefault && !current.isDefault) this.clearDefault(userId)
        const address: Address = {
            ...current,
            ...definedOnly(data),
            isDefault: makeDefault || current.isDefault,
            updatedAt: new Date(),
        }
        assertAddressChecks(address)
        this.addresses.set(id, address)
        return { ...address }
    }

    async delete(id: string, userId: string) {
        const current = this.addresses.get(id)
        if (!current || current.userId !== userId) return false

        this.addresses.delete(id)
        if (current.isDefault) {
            const [next] = this.ofUser(userId).sort(byAddressListOrder)
            if (next) this.addresses.set(next.id, { ...next, isDefault: true })
        }
        return true
    }

    private ofUser(userId: string): Address[] {
        return [...this.addresses.values()].filter((address) => address.userId === userId).map((address) => ({ ...address }))
    }

    private clearDefault(userId: string): void {
        for (const address of this.addresses.values()) {
            if (address.userId === userId && address.isDefault) this.addresses.set(address.id, { ...address, isDefault: false })
        }
    }
}

const byAddressListOrder = (a: Address, b: Address): number =>
    Number(b.isDefault) - Number(a.isDefault) || b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : 1)

// mesmos CHECKs da migration 20261214160000_addresses_orders
function assertAddressChecks(address: Address): void {
    if (!/^[A-Z]{2}$/.test(address.state)) throw new Error('CHECK Address_state_uf')
    if (!/^\d{8}$/.test(address.zip)) throw new Error('CHECK Address_zip_digits')
    if ((address.lat === null) !== (address.lng === null)) throw new Error('CHECK Address_coordinates_valid')
}

export class InMemoryOrderRepository implements OrderRepository {
    private readonly orders = new Map<string, Order>()
    private readonly items: OrderDetails['items'] = []
    private lastItemOptionId = 0
    private readonly events: OrderStatusEvent[] = []
    // pagamento online, pelo id do pedido
    private readonly payments = new Map<string, Payment>()
    private lastItemId = 0
    private lastEventId = 0
    private lastCreatedAt = 0

    // conta excluída: os pedidos ficam, sem o endereço de entrega
    eraseShippingOfUser(userId: string): void {
        for (const order of this.orders.values()) {
            if (order.userId !== userId) continue
            this.orders.set(order.id, {
                ...order,
                shippingLabel: '',
                shippingAddress: ERASED_ADDRESS,
                shippingZip: '',
                shippingLat: null,
                shippingLng: null,
            })
        }
    }
    private beforeCreate: (() => Promise<void>) | undefined

    constructor(
        private readonly users: InMemoryUserRepository,
        private readonly products: InMemoryProductRepository,
        private readonly stores: InMemoryStoreRepository
    ) {}

    // Para testes: roda uma vez, entre a cotação e a gravação do próximo pedido.
    // Simula outra requisição mexendo num produto nesse intervalo.
    beforeNextCreate(hook: () => Promise<void>): void {
        this.beforeCreate = hook
    }

    async create({ userId, shipping, items, payment, ...data }: NewOrderData) {
        const hook = this.beforeCreate
        this.beforeCreate = undefined
        if (hook) await hook()

        // como na transação: confere todos os itens antes de gravar
        for (const item of items) {
            const product = await this.products.findById(item.productId)
            if (!product?.isActive || !product.isAvailable || currentUnitPrice(product, item.options) !== item.priceCents) {
                throw new OrderItemChangedError(item.productId)
            }
        }

        this.lastCreatedAt = Math.max(Date.now(), this.lastCreatedAt + 1)
        const now = new Date(this.lastCreatedAt)
        const order: Order = {
            id: randomUUID(),
            userId,
            ...data,
            paidAt: null,
            shippingLabel: shipping.label,
            shippingAddress: shipping.address,
            shippingCity: shipping.city,
            shippingState: shipping.state,
            shippingZip: shipping.zip,
            shippingLat: shipping.lat,
            shippingLng: shipping.lng,
            deliveryPartnerId: null,
            deliveryCodeAttempts: 0,
            deliveryCodeLockedUntil: null,
            ...NO_PARTNER_LOCATION,
            createdAt: now,
            updatedAt: now,
        }
        if (!this.stores.snapshot(order.storeId)) throw new Error('FOREIGN KEY Order_storeId_fkey')
        assertOrderChecks(order)
        this.orders.set(order.id, order)
        for (const { options, ...item } of items) {
            assertOrderItemChecks(item)
            const itemId = ++this.lastItemId
            this.items.push({
                id: itemId,
                orderId: order.id,
                ...item,
                options: options.map(({ groupName, name, priceCents }) => ({
                    id: ++this.lastItemOptionId,
                    orderItemId: itemId,
                    groupName,
                    name,
                    priceCents,
                })),
            })
        }
        if (payment) {
            const record: Payment = {
                id: randomUUID(),
                orderId: order.id,
                accountId: payment.accountId,
                status: PaymentStatus.PENDING,
                statusDetail: '',
                amountCents: payment.amountCents,
                applicationFeeCents: payment.applicationFeeCents,
                providerOrderId: null,
                providerPaymentId: null,
                pixQrCode: null,
                pixQrCodeBase64: null,
                pixTicketUrl: null,
                expiresAt: payment.expiresAt,
                checkedAt: null,
                refundedAt: null,
                createdAt: now,
                updatedAt: now,
            }
            assertPaymentChecks(record)
            this.payments.set(order.id, record)
        }
        this.addEvent(order.id, data.status, UserRole.CLIENTE, '')
        return this.details(order)
    }

    async findById(id: string) {
        const order = this.orders.get(id)
        return order ? this.details(order) : null
    }

    async list({ storeId, userId, partnerUserId, statuses, storeVisible, skip, take }: OrderListFilter) {
        const matches = [...this.orders.values()]
            .filter((order) => storeId === undefined || order.storeId === storeId)
            .filter((order) => userId === undefined || order.userId === userId)
            .filter(
                (order) =>
                    !storeVisible ||
                    OFFLINE_PAYMENT_METHODS.includes(order.paymentMethod) ||
                    order.paidAt !== null ||
                    this.payments.get(order.id)?.status === PaymentStatus.REFUND_FAILED
            )
            .filter((order) => statuses === undefined || statuses.includes(order.status))
            .filter((order) => partnerUserId === undefined || this.partnerUserIdOf(order) === partnerUserId)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : 1))
        return { items: matches.slice(skip, skip + take).map((order) => this.details(order)), total: matches.length }
    }

    async hasReceived(userId: string, productId: string) {
        return [...this.orders.values()].some(
            (order) =>
                order.userId === userId &&
                order.status === OrderStatus.DELIVERED &&
                this.items.some((item) => item.orderId === order.id && item.productId === productId)
        )
    }

    async changeStatus(change: StatusChange) {
        const current = this.orders.get(change.orderId)
        if (!current || !change.from.includes(current.status) || current.deliveryPartnerId !== change.expectedPartnerId) {
            return null
        }

        const order: Order = {
            ...current,
            status: change.to,
            deliveryPartnerId: change.deliveryPartnerId === undefined ? current.deliveryPartnerId : change.deliveryPartnerId,
            paidAt: change.paidAt ?? current.paidAt,
            ...NO_PARTNER_LOCATION,
            updatedAt: new Date(),
        }
        assertOrderChecks(order)
        this.orders.set(order.id, order)
        if (change.payment) this.applyPayment(order.id, change.payment)
        this.addEvent(order.id, change.to, change.actorRole, change.note)
        return this.details(order)
    }

    async updatePartnerLocation(partnerUserId: string, { lat, lng, at }: PartnerLocation) {
        let count = 0
        for (const order of this.orders.values()) {
            if (order.status !== OrderStatus.OUT_FOR_DELIVERY || this.partnerUserIdOf(order) !== partnerUserId) continue
            const updated: Order = { ...order, partnerLat: lat, partnerLng: lng, partnerLocatedAt: at }
            assertOrderChecks(updated)
            this.orders.set(order.id, updated)
            count++
        }
        return count
    }

    async registerFailedCodeAttempt(id: string, maxAttempts: number, lockedUntil: Date) {
        const order = this.orders.get(id)
        if (!order) throw new Error(`Pedido ${id} não existe`)
        const attempts = order.deliveryCodeAttempts + 1
        const locked = attempts >= maxAttempts
        this.orders.set(id, {
            ...order,
            deliveryCodeAttempts: locked ? 0 : attempts,
            deliveryCodeLockedUntil: locked ? lockedUntil : order.deliveryCodeLockedUntil,
        })
        return locked
    }

    async updatePayment(orderId: string, update: PaymentUpdate) {
        this.applyPayment(orderId, update)
        const order = this.orders.get(orderId)
        if (!order) throw new Error(`Pedido ${orderId} não existe`)
        return this.details(order)
    }

    async findByProviderPaymentId(providerPaymentId: string) {
        for (const payment of this.payments.values()) {
            if (payment.providerPaymentId === providerPaymentId) return this.findById(payment.orderId)
        }
        return null
    }

    async listPaymentsToCheck({ now, checkedBefore, limit }: PaymentCheckFilter) {
        return [...this.orders.values()]
            .filter((order) => {
                const payment = this.payments.get(order.id)
                if (order.status !== OrderStatus.AWAITING_PAYMENT || payment?.status !== PaymentStatus.PENDING) return false
                return (
                    (payment.expiresAt !== null && payment.expiresAt <= now) ||
                    payment.checkedAt === null ||
                    payment.checkedAt < checkedBefore
                )
            })
            .sort((a, b) => {
                const checkedAt = ({ id }: Order) => this.payments.get(id)?.checkedAt?.getTime() ?? 0
                return (
                    checkedAt(a) - checkedAt(b) ||
                    a.createdAt.getTime() - b.createdAt.getTime() ||
                    (a.id < b.id ? -1 : 1)
                )
            })
            .slice(0, limit)
            .map((order) => this.details(order))
    }

    // Para testes: o pagamento como está gravado
    paymentOf(orderId: string): Payment | undefined {
        const payment = this.payments.get(orderId)
        return payment ? { ...payment } : undefined
    }

    private applyPayment(orderId: string, update: PaymentUpdate): void {
        const current = this.payments.get(orderId)
        if (!current) throw new Error(`Pedido ${orderId} sem pagamento online`)
        if (update.providerPaymentId) {
            for (const other of this.payments.values()) {
                if (other.orderId !== orderId && other.providerPaymentId === update.providerPaymentId) {
                    throw new Error('UNIQUE Payment_providerPaymentId_key')
                }
            }
        }
        const payment: Payment = { ...current, ...definedOnly(update), updatedAt: new Date() }
        assertPaymentChecks(payment)
        this.payments.set(orderId, payment)
    }

    // Para testes: muda a hora em que o pedido foi entregue
    setDeliveredAt(orderId: string, at: Date): void {
        const event = this.events.find((item) => item.orderId === orderId && item.status === OrderStatus.DELIVERED)
        if (!event) throw new Error(`Pedido ${orderId} não foi entregue`)
        event.createdAt = at
    }

    async dailyRevenue({ storeId, fromDay }: RevenueFilter) {
        const days = new Map<string, DailyRevenue>()
        for (const event of this.events) {
            const order = this.orders.get(event.orderId)
            if (event.status !== OrderStatus.DELIVERED || order?.status !== OrderStatus.DELIVERED) continue
            if (storeId !== undefined && order.storeId !== storeId) continue
            const day = businessDay(event.createdAt)
            if (day < fromDay) continue
            days.set(day, { day, ...addSale(days.get(day), order) })
        }
        return [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1))
    }

    async feesByStore({ start, end }: DayRange) {
        const byStore = new Map<string, StoreFees>()
        for (const event of this.events) {
            const order = this.orders.get(event.orderId)
            if (event.status !== OrderStatus.DELIVERED || order?.status !== OrderStatus.DELIVERED) continue
            const day = businessDay(event.createdAt)
            if (day < start || day > end) continue
            const { id, slug, name } = this.stores.snapshot(order.storeId)!
            const onlineFeeCents = this.payments.get(order.id)?.applicationFeeCents ?? 0
            byStore.set(id, {
                store: { id, slug, name },
                ...addSale(byStore.get(id), order),
                onlineFeeCents: (byStore.get(id)?.onlineFeeCents ?? 0) + onlineFeeCents,
            })
        }
        return [...byStore.values()].sort(
            (a, b) => b.platformFeeCents - a.platformFeeCents || (a.store.name < b.store.name ? -1 : 1)
        )
    }

    private addEvent(orderId: string, status: OrderStatus, actorRole: UserRole | null, note: string): void {
        this.events.push({ id: ++this.lastEventId, orderId, status, actorRole, note, createdAt: new Date() })
    }

    private partnerUserIdOf(order: Order): string | undefined {
        if (!order.deliveryPartnerId) return undefined
        return this.users.partnerByProfileId(order.deliveryPartnerId)?.user.id
    }

    private details(order: Order): OrderDetails {
        const customer = this.users.snapshot(order.userId)
        const partner = order.deliveryPartnerId ? this.users.partnerByProfileId(order.deliveryPartnerId) : null
        const payment = this.payments.get(order.id)
        const store = this.stores.snapshot(order.storeId)
        if (!store) throw new Error(`Loja ${order.storeId} não existe`)
        return {
            ...order,
            store: {
                id: store.id,
                slug: store.slug,
                name: store.name,
                phone: store.phone,
                address: store.address,
                city: store.city,
                state: store.state,
                lat: store.lat,
                lng: store.lng,
            },
            payment: payment ? { ...payment } : null,
            items: this.items.filter((item) => item.orderId === order.id).map((item) => ({ ...item })),
            statusHistory: this.events.filter((event) => event.orderId === order.id).map((event) => ({ ...event })),
            user: { id: customer.id, name: customer.name, email: customer.email, phone: customer.phone },
            deliveryPartner: partner
                ? {
                      vehicleType: partner.profile.vehicleType,
                      user: { id: partner.user.id, name: partner.user.name, phone: partner.user.phone },
                  }
                : null,
        }
    }
}

const addSale = (sum: RevenueSum | undefined, order: Order): RevenueSum => ({
    totalCents: (sum?.totalCents ?? 0) + order.totalCents - order.platformFeeCents,
    platformFeeCents: (sum?.platformFeeCents ?? 0) + order.platformFeeCents,
    orders: (sum?.orders ?? 0) + 1,
})

// mesmos CHECKs das migrations 20261214160000_addresses_orders e 20261225120000_platform_fee
function assertOrderChecks(order: Order): void {
    if (order.subtotalCents <= 0) throw new Error('CHECK Order_subtotalCents_positive')
    if (order.platformFeeCents < 0) throw new Error('CHECK Order_platformFeeCents_not_negative')
    if (order.deliveryFeeCents < 0) throw new Error('CHECK Order_deliveryFeeCents_not_negative')
    if (order.totalCents !== order.subtotalCents + order.deliveryFeeCents + order.platformFeeCents)
        throw new Error('CHECK Order_total_matches')
    if (
        order.changeForCents !== null &&
        (order.paymentMethod !== PaymentMethod.CASH || order.changeForCents <= order.totalCents)
    ) {
        throw new Error('CHECK Order_changeFor_cash_above_total')
    }
    if (!/^\d{6}$/.test(order.deliveryCode)) throw new Error('CHECK Order_deliveryCode_digits')
    // mesmos CHECKs da migration 20261216100100_online_payments
    const online = !OFFLINE_PAYMENT_METHODS.includes(order.paymentMethod)
    if (order.status === OrderStatus.DELIVERED && order.paidAt === null) throw new Error('CHECK Order_paid_when_delivered')
    if (!online && (order.status === OrderStatus.DELIVERED) !== (order.paidAt !== null)) {
        throw new Error('CHECK Order_offline_paid_on_delivery')
    }
    if (
        online &&
        order.status !== OrderStatus.AWAITING_PAYMENT &&
        order.status !== OrderStatus.CANCELLED &&
        order.paidAt === null
    ) {
        throw new Error('CHECK Order_online_paid_before_store')
    }
    if (order.status === OrderStatus.AWAITING_PAYMENT && (!online || order.paidAt !== null)) {
        throw new Error('CHECK Order_awaiting_payment_online')
    }
    const { partnerLat: lat, partnerLng: lng, partnerLocatedAt: at } = order
    const noLocation = lat === null && lng === null && at === null
    const validLocation =
        order.status === OrderStatus.OUT_FOR_DELIVERY &&
        lat !== null &&
        lng !== null &&
        at !== null &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180
    if (!noLocation && !validLocation) throw new Error('CHECK Order_partnerLocation_valid')
}

const NO_PARTNER_LOCATION = { partnerLat: null, partnerLng: null, partnerLocatedAt: null }

function assertPaymentChecks(payment: Payment): void {
    if (payment.amountCents <= 0) throw new Error('CHECK Payment_amountCents_positive')
    if (payment.applicationFeeCents < 0 || payment.applicationFeeCents >= payment.amountCents) {
        throw new Error('CHECK Payment_applicationFeeCents_range')
    }
    if ((payment.status === PaymentStatus.REFUNDED) !== (payment.refundedAt !== null)) {
        throw new Error('CHECK Payment_refundedAt_when_refunded')
    }
}

function assertOrderItemChecks(item: Omit<NewOrderItem, 'options'>): void {
    if (item.priceCents <= 0) throw new Error('CHECK OrderItem_priceCents_positive')
    if (item.quantity <= 0) throw new Error('CHECK OrderItem_quantity_positive')
}

// mesmos CHECKs da migration 20261214130000_product_catalog
function assertProductChecks(product: Product): void {
    if (product.priceCents <= 0) throw new Error('CHECK Product_priceCents_positive')
    if (product.originalPriceCents !== null && product.originalPriceCents <= product.priceCents) {
        throw new Error('CHECK Product_originalPriceCents_above_price')
    }
}

// storeCategory: a categoria do produto é a da loja dele
function matchesFilter(
    product: Product,
    filter: Omit<ProductListFilter, 'sort' | 'skip' | 'take'>,
    storeCategory: string
): boolean {
    if (!filter.includeHidden && !product.isActive) return false
    if (filter.storeId !== undefined && product.storeId !== filter.storeId) return false
    if (filter.category !== undefined && storeCategory !== filter.category) return false
    if (filter.isOrganic !== undefined && product.isOrganic !== filter.isOrganic) return false
    if (filter.minPriceCents !== undefined && product.priceCents < filter.minPriceCents) return false
    if (filter.maxPriceCents !== undefined && product.priceCents > filter.maxPriceCents) return false
    if (filter.isAvailable !== undefined && product.isAvailable !== filter.isAvailable) return false
    if (filter.onSale !== undefined && (product.originalPriceCents !== null) !== filter.onSale) return false
    return filter.searchTerms.every(
        ({ text, categories }) => product.searchText.includes(text) || categories.includes(storeCategory),
    )
}

const byId = (a: Product, b: Product): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

const PRODUCT_COMPARATORS: Record<ProductListFilter['sort'], (a: Product, b: Product) => number> = {
    newest: (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || byId(a, b),
    price_asc: (a, b) => a.priceCents - b.priceCents || byId(a, b),
    price_desc: (a, b) => b.priceCents - a.priceCents || byId(a, b),
    rating: (a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount || byId(a, b),
    // comparação byte a byte, como a collation C do banco
    name: (a, b) => (a.searchText < b.searchText ? -1 : a.searchText > b.searchText ? 1 : 0) || byId(a, b),
}

// a loja 1 da migration 20261219120000_multi_store, que todo teste já encontra
export const PRIMARY_STORE_ID = '09a09842-af75-454d-8d3f-809dad4e53da'

export type NewStore = Pick<Store, 'slug' | 'name'> & Partial<Omit<Store, 'id' | 'createdAt' | 'updatedAt'>>

export class InMemoryStoreRepository implements StoreRepository {
    private readonly stores = new Map<string, Store>()
    private lastCreatedAt = 0
    // no banco é um COUNT nas tabelas de produtos e entregadores
    private counters: { products: InMemoryProductRepository; users: InMemoryUserRepository } | null = null

    countWith(products: InMemoryProductRepository, users: InMemoryUserRepository): void {
        this.counters = { products, users }
    }

    constructor() {
        // como a migration: ativa, aberta, R$ 4,99 de entrega e grátis acima de R$ 60, sem endereço
        this.add({ slug: 'mucurifood', name: 'MucuriFood', status: StoreStatus.ACTIVE, isOpen: true }, PRIMARY_STORE_ID)
    }

    async findById(id: string) {
        return this.snapshot(id)
    }

    async findBySlug(slug: string) {
        const store = [...this.stores.values()].find((candidate) => candidate.slug === slug)
        return store ? { ...store } : null
    }

    async findManyByIds(ids: string[]) {
        return ids.flatMap((id) => {
            const store = this.stores.get(id)
            return store ? [{ ...store }] : []
        })
    }

    async listByStatus(status: StoreStatus) {
        return [...this.stores.values()].filter((store) => store.status === status).map((store) => ({ ...store }))
    }

    async list() {
        return [...this.stores.values()]
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
            .map((store) => ({ ...store }))
    }

    async create(data: NewStoreData) {
        return this.add(data)
    }

    async update(id: string, data: StoreSettingsUpdate) {
        return this.set(id, definedOnly(data))
    }

    async findPrimary() {
        const [first] = [...this.stores.values()].sort(
            (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1)
        )
        return first ? { ...first } : null
    }

    async updateLocation(id: string, data: StoreLocationData) {
        return this.set(id, data)
    }

    async setStatus(id: string, change: StoreStatusChange) {
        return this.set(id, change)
    }

    async checklistCounts() {
        const products = this.counters?.products.activeByStore() ?? new Map<string, number>()
        const partners = this.counters?.users.activePartnersByStore() ?? new Map<string, number>()
        return new Map(
            [...this.stores.keys()].map((id) => [
                id,
                { activeProducts: products.get(id) ?? 0, deliveryPartners: partners.get(id) ?? 0 },
            ])
        )
    }

    // para os testes: uma loja a mais (ativa e aberta, salvo o que vier)
    add(data: NewStore, id: string = randomUUID()): Store {
        if ([...this.stores.values()].some((store) => store.slug === data.slug)) throw new Error('UNIQUE Store_slug_key')
        this.lastCreatedAt = Math.max(Date.now(), this.lastCreatedAt + 1)
        const now = new Date(this.lastCreatedAt)
        const store: Store = {
            id,
            category: 'lanchonetes',
            description: '',
            phone: '',
            logo: '',
            status: StoreStatus.ACTIVE,
            statusReason: '',
            statusChangedAt: null,
            isOpen: true,
            address: null,
            city: null,
            state: null,
            zip: null,
            lat: null,
            lng: null,
            deliveryFeeCents: 499,
            freeDeliveryAboveCents: 6000,
            minOrderCents: 0,
            ...data,
            createdAt: now,
            updatedAt: now,
        }
        assertStoreChecks(store)
        this.stores.set(id, store)
        return { ...store }
    }

    // para os testes: muda campos que ainda não têm rota (situação, aberta, taxas)
    set(id: string, changes: Partial<Omit<Store, 'id'>>): Store {
        const current = this.stores.get(id)
        if (!current) throw new Error(`Loja ${id} não existe`)
        const store: Store = { ...current, ...changes, updatedAt: new Date() }
        assertStoreChecks(store)
        this.stores.set(id, store)
        return { ...store }
    }

    snapshot(id: string): Store | null {
        const store = this.stores.get(id)
        return store ? { ...store } : null
    }
}

// mesmos CHECKs da migration 20261219120000_multi_store
function assertStoreChecks(store: Store): void {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(store.slug) || store.slug.length > 60) throw new Error('CHECK Store_slug_format')
    if (store.name.trim() === '') throw new Error('CHECK Store_name_not_blank')
    if (store.deliveryFeeCents < 0) throw new Error('CHECK Store_deliveryFeeCents_not_negative')
    if (store.freeDeliveryAboveCents !== null && store.freeDeliveryAboveCents <= 0) {
        throw new Error('CHECK Store_freeDeliveryAboveCents_positive')
    }
    if (store.minOrderCents < 0) throw new Error('CHECK Store_minOrderCents_not_negative')
    const location = [store.address, store.city, store.state, store.zip, store.lat, store.lng]
    const missing = location.filter((value) => value === null).length
    if (missing !== 0 && missing !== location.length) throw new Error('CHECK Store_location_complete')
}

// como a transação do Prisma: cada repositório apaga a sua parte
// Aparelhos inscritos nas notificações, por endpoint (único, como no banco)
export class InMemoryPushSubscriptionRepository implements PushSubscriptionRepository {
    readonly subscriptions = new Map<string, StoredPushSubscription & { savedAt: number }>()
    private sequence = 0

    async save(userId: string, data: PushSubscriptionData): Promise<void> {
        const current = this.subscriptions.get(data.endpoint)
        this.sequence += 1
        this.subscriptions.set(data.endpoint, { id: current?.id ?? randomUUID(), userId, ...data, savedAt: this.sequence })
        const own = [...this.subscriptions.values()]
            .filter((row) => row.userId === userId)
            .sort((a, b) => b.savedAt - a.savedAt)
        for (const extra of own.slice(MAX_PUSH_DEVICES_PER_USER)) this.subscriptions.delete(extra.endpoint)
    }

    async remove(userId: string, endpoint: string): Promise<void> {
        if (this.subscriptions.get(endpoint)?.userId === userId) this.subscriptions.delete(endpoint)
    }

    async listForUsers(userIds: readonly string[]): Promise<StoredPushSubscription[]> {
        return [...this.subscriptions.values()]
            .filter((row) => userIds.includes(row.userId))
            .map(({ savedAt: _savedAt, ...row }) => row)
    }

    async removeByEndpoint(endpoint: string): Promise<void> {
        this.subscriptions.delete(endpoint)
    }

    deleteAllOfUser(userId: string): void {
        for (const [endpoint, row] of this.subscriptions) if (row.userId === userId) this.subscriptions.delete(endpoint)
    }
}

// Contagens dos limites de requisições, como a tabela RateLimitCounter
export class InMemoryRateLimitRepository implements RateLimitRepository {
    readonly counters = new Map<string, RateLimitHit>()

    async increment(key: string, now: Date, windowMs: number): Promise<RateLimitHit> {
        const current = this.counters.get(key)
        const next =
            current && current.resetAt > now
                ? { hits: current.hits + 1, resetAt: current.resetAt }
                : { hits: 1, resetAt: new Date(now.getTime() + windowMs) }
        this.counters.set(key, next)
        return { ...next }
    }

    async decrement(key: string, now: Date): Promise<void> {
        const current = this.counters.get(key)
        if (current && current.resetAt > now && current.hits > 0) current.hits -= 1
    }

    async reset(key: string): Promise<void> {
        this.counters.delete(key)
    }

    async deleteExpired(now: Date): Promise<number> {
        let deleted = 0
        for (const [key, counter] of this.counters) {
            if (counter.resetAt <= now) {
                this.counters.delete(key)
                deleted += 1
            }
        }
        return deleted
    }
}

export class InMemoryReviewRepository implements ReviewRepository {
    private readonly reviews = new Map<string, Review>()
    private lastCreatedAt = 0

    constructor(
        private readonly users: InMemoryUserRepository,
        private readonly products: InMemoryProductRepository
    ) {}

    // conta excluída: as notas ficam, sem o comentário
    eraseCommentsOfUser(userId: string): void {
        for (const review of this.reviews.values()) {
            if (review.userId === userId) this.reviews.set(review.id, { ...review, comment: '' })
        }
    }

    async save({ userId, productId, rating, comment }: NewReviewData) {
        const current = [...this.reviews.values()].find((item) => item.userId === userId && item.productId === productId)
        // datas sempre crescentes: "a mais recente" fica previsível nos testes
        this.lastCreatedAt = Math.max(Date.now(), this.lastCreatedAt + 1)
        const now = new Date(this.lastCreatedAt)
        return this.write(
            current
                ? { ...current, rating, comment, updatedAt: now }
                : {
                      id: randomUUID(),
                      productId,
                      userId,
                      rating,
                      comment,
                      reply: '',
                      repliedAt: null,
                      hiddenAt: null,
                      createdAt: now,
                      updatedAt: now,
                  }
        )
    }

    async findById(id: string) {
        const review = this.reviews.get(id)
        return review ? this.details(review) : null
    }

    async list({ productId, storeId, visibleOnly, unanswered, skip, take }: ReviewListFilter) {
        const all = await this.newestFirst()
        const matches = all
            .filter((review) => productId === undefined || review.productId === productId)
            .filter((review) => storeId === undefined || review.product.storeId === storeId)
            .filter((review) => !(visibleOnly || unanswered) || review.hiddenAt === null)
            .filter((review) => !unanswered || review.reply === '')
        return { items: matches.slice(skip, skip + take), total: matches.length }
    }

    async listByUser(userId: string, productIds?: string[]) {
        const all = await this.newestFirst()
        return all.filter(
            (review) => review.userId === userId && (productIds === undefined || productIds.includes(review.productId))
        )
    }

    async countByRating(productId: string) {
        const counts = new Map<number, number>()
        for (const review of this.reviews.values()) {
            if (review.productId !== productId || review.hiddenAt) continue
            counts.set(review.rating, (counts.get(review.rating) ?? 0) + 1)
        }
        return counts
    }

    async storeSummary(storeId: string) {
        return summarizeRatings((await this.newestFirst()).filter((review) => review.product.storeId === storeId))
    }

    async reply(id: string, reply: string, at: Date) {
        return this.write({ ...this.existing(id), reply, repliedAt: at, updatedAt: new Date() })
    }

    async setHidden(id: string, hiddenAt: Date | null) {
        return this.write({ ...this.existing(id), hiddenAt, updatedAt: new Date() })
    }

    private existing(id: string): Review {
        const review = this.reviews.get(id)
        if (!review) throw new Error(`Avaliação ${id} não existe`)
        return review
    }

    // grava com os CHECKs da migration 20261223180000_product_reviews e refaz a média do produto
    private async write(review: Review): Promise<ReviewDetails> {
        if (review.rating < 1 || review.rating > 5) throw new Error('CHECK Review_rating_range')
        if ((review.reply === '') !== (review.repliedAt === null)) throw new Error('CHECK Review_reply_dated')
        this.reviews.set(review.id, review)
        const { average, count } = summarizeRatings(
            [...this.reviews.values()].filter((item) => item.productId === review.productId)
        )
        this.products.set(review.productId, { rating: average, reviewCount: count })
        return this.details(review)
    }

    private async newestFirst(): Promise<ReviewDetails[]> {
        const all = await Promise.all([...this.reviews.values()].map((review) => this.details(review)))
        return all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : 1))
    }

    private async details(review: Review): Promise<ReviewDetails> {
        const [user, product] = await Promise.all([
            this.users.findById(review.userId),
            this.products.findById(review.productId),
        ])
        if (!user || !product) throw new Error('FOREIGN KEY Review')
        return {
            ...review,
            user: { name: user.name, deletedAt: user.deletedAt },
            product: { id: product.id, name: product.name, image: product.image, storeId: product.storeId },
        }
    }
}

function summarizeRatings(reviews: Review[]): RatingSummary {
    const visible = reviews.filter((review) => review.hiddenAt === null)
    const points = visible.reduce((sum, review) => sum + review.rating, 0)
    return { average: visible.length === 0 ? 0 : points / visible.length, count: visible.length }
}

export class InMemoryAccountRepository implements AccountRepository {
    constructor(
        private readonly repos: {
            users: InMemoryUserRepository
            addresses: InMemoryAddressRepository
            orders: InMemoryOrderRepository
            reviews: InMemoryReviewRepository
            refreshTokens: InMemoryRefreshTokenRepository
            passwordResetTokens: InMemoryPasswordResetTokenRepository
            pushSubscriptions: InMemoryPushSubscriptionRepository
        }
    ) {}

    async erase(erasure: AccountErasure): Promise<void> {
        const { users, addresses, orders, reviews, refreshTokens, passwordResetTokens, pushSubscriptions } = this.repos
        users.erase(erasure)
        addresses.deleteAllOfUser(erasure.userId)
        orders.eraseShippingOfUser(erasure.userId)
        reviews.eraseCommentsOfUser(erasure.userId)
        pushSubscriptions.deleteAllOfUser(erasure.userId)
        for (const [id, token] of refreshTokens.tokens) if (token.userId === erasure.userId) refreshTokens.tokens.delete(id)
        for (const [id, token] of passwordResetTokens.tokens)
            if (token.userId === erasure.userId) passwordResetTokens.tokens.delete(id)
    }
}

export class InMemoryPaymentAccountRepository implements PaymentAccountRepository {
    readonly accounts = new Map<string, PaymentAccount>()

    async findById(id: string) {
        return this.copy(this.accounts.get(id))
    }

    async findCurrent(storeId: string) {
        return this.copy(this.inUse(storeId)[0])
    }

    async listByProviderUserId(providerUserId: string) {
        return [...this.accounts.values()]
            .filter((account) => account.providerUserId === providerUserId)
            .map((account) => ({ ...account }))
    }

    async connect({ storeId, providerUserId, ...tokens }: ConnectedAccountData) {
        for (const account of this.inUse(storeId)) account.status = PaymentAccountStatus.DISCONNECTED
        const known = [...this.accounts.values()].find(
            (account) => account.storeId === storeId && account.providerUserId === providerUserId
        )
        const now = new Date()
        const account: PaymentAccount = {
            id: known?.id ?? randomUUID(),
            storeId,
            providerUserId,
            ...tokens,
            status: PaymentAccountStatus.CONNECTED,
            renewingAt: null,
            createdAt: known?.createdAt ?? now,
            updatedAt: now,
        }
        this.accounts.set(account.id, account)
        return { ...account }
    }

    async disconnect(storeId: string) {
        for (const account of this.inUse(storeId)) account.status = PaymentAccountStatus.DISCONNECTED
    }

    async markReconnect(id: string, refusedAccessToken: string) {
        const account = this.accounts.get(id)
        if (account?.accessToken !== refusedAccessToken || account.status !== PaymentAccountStatus.CONNECTED) return
        account.status = PaymentAccountStatus.RECONNECT
    }

    async claimRenewal(id: string, now: Date, staleBefore: Date) {
        const account = this.accounts.get(id)
        if (!account || (account.renewingAt && account.renewingAt >= staleBefore)) return false
        account.renewingAt = now
        return true
    }

    async saveRenewal(id: string, tokens: PaymentAccountTokens) {
        Object.assign(this.accounts.get(id)!, tokens, { renewingAt: null })
    }

    private inUse(storeId: string): PaymentAccount[] {
        return [...this.accounts.values()].filter(
            (account) => account.storeId === storeId && account.status !== PaymentAccountStatus.DISCONNECTED
        )
    }

    private copy(account: PaymentAccount | undefined): PaymentAccount | null {
        return account ? { ...account } : null
    }
}

export interface InMemoryRepositories extends Repositories {
    users: InMemoryUserRepository
    refreshTokens: InMemoryRefreshTokenRepository
    passwordResetTokens: InMemoryPasswordResetTokenRepository
    products: InMemoryProductRepository
    addresses: InMemoryAddressRepository
    orders: InMemoryOrderRepository
    paymentAccounts: InMemoryPaymentAccountRepository
    reviews: InMemoryReviewRepository
    store: InMemoryStoreRepository
    accounts: InMemoryAccountRepository
    pushSubscriptions: InMemoryPushSubscriptionRepository
    rateLimits: InMemoryRateLimitRepository
}

// rateLimits: passe a mesma tabela a dois apps para simular duas instâncias da API
export const createInMemoryRepositories = (
    rateLimits = new InMemoryRateLimitRepository()
): InMemoryRepositories => {
    const store = new InMemoryStoreRepository()
    const users = new InMemoryUserRepository(store)
    const optionGroups = new InMemoryOptionGroupRepository()
    const products = new InMemoryProductRepository(store, optionGroups)
    store.countWith(products, users)
    const refreshTokens = new InMemoryRefreshTokenRepository()
    const passwordResetTokens = new InMemoryPasswordResetTokenRepository()
    const addresses = new InMemoryAddressRepository()
    const orders = new InMemoryOrderRepository(users, products, store)
    const reviews = new InMemoryReviewRepository(users, products)
    const pushSubscriptions = new InMemoryPushSubscriptionRepository()
    return {
        users,
        refreshTokens,
        passwordResetTokens,
        products,
        optionGroups,
        addresses,
        orders,
        paymentAccounts: new InMemoryPaymentAccountRepository(),
        reviews,
        store,
        accounts: new InMemoryAccountRepository({
            users,
            addresses,
            orders,
            reviews,
            refreshTokens,
            passwordResetTokens,
            pushSubscriptions,
        }),
        pushSubscriptions,
        rateLimits,
    }
}

function definedOnly<T extends object>(value: T): Partial<T> {
    return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>
}

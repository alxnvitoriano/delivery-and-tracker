import { randomUUID } from 'node:crypto'
import type { UserRole } from '../../src/enums/UserRole.js'
import { DuplicateEmailError } from '../../src/errors/AppError.js'
import type { DeliveryPartner, PasswordResetToken, RefreshToken, User } from '../../src/generated/prisma/client.js'
import type { Repositories } from '../../src/repositories/index.js'
import type {
    NewPasswordResetToken,
    PasswordResetTokenRepository,
} from '../../src/repositories/PasswordResetTokenRepository.js'
import type { NewRefreshToken, RefreshTokenRepository } from '../../src/repositories/RefreshTokenRepository.js'
import type {
    CreateUserData,
    DeliveryPartnerUpdate,
    ProfileUpdate,
    UserListFilter,
    UserRepository,
} from '../../src/repositories/UserRepository.js'
import type { UserWithProfile } from '../../src/types/auth.js'

// Implementações em memória das mesmas interfaces usadas com o Prisma.
// Seguem a semântica do banco (e-mail único, updates condicionais) para que
// os testes exercitem as regras de negócio sem depender da Neon.

export class InMemoryUserRepository implements UserRepository {
    private readonly users = new Map<string, User>()
    private readonly profiles = new Map<string, DeliveryPartner>()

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
            createdAt: now,
            updatedAt: now,
        }
        this.users.set(user.id, user)
        if (data.deliveryPartner) {
            this.profiles.set(user.id, {
                id: randomUUID(),
                userId: user.id,
                vehicleType: data.deliveryPartner.vehicleType,
                isAvailable: false,
                createdAt: now,
                updatedAt: now,
            })
        }
        return this.withProfile(user)
    }

    async list({ role, isActive, skip, take }: UserListFilter) {
        const matches = [...this.users.values()]
            .filter((user) => (role === undefined || user.role === role) && (isActive === undefined || user.isActive === isActive))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        return { items: matches.slice(skip, skip + take).map((user) => this.withProfile(user)), total: matches.length }
    }

    async updateProfile(id: string, data: ProfileUpdate) {
        return this.update(id, definedOnly(data))
    }

    async updateDeliveryPartner(id: string, { vehicleType, ...userData }: DeliveryPartnerUpdate) {
        if (vehicleType) this.updateProfileRecord(id, { vehicleType })
        return this.update(id, definedOnly(userData))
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

    private get(id: string): User {
        const user = this.users.get(id)
        if (!user) throw new Error(`Usuário ${id} não existe`)
        return user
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
        return { ...user, deliveryPartner: profile ? { ...profile } : null }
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

export interface InMemoryRepositories extends Repositories {
    users: InMemoryUserRepository
    refreshTokens: InMemoryRefreshTokenRepository
    passwordResetTokens: InMemoryPasswordResetTokenRepository
}

export const createInMemoryRepositories = (): InMemoryRepositories => ({
    users: new InMemoryUserRepository(),
    refreshTokens: new InMemoryRefreshTokenRepository(),
    passwordResetTokens: new InMemoryPasswordResetTokenRepository(),
})

function definedOnly<T extends object>(value: T): Partial<T> {
    return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>
}

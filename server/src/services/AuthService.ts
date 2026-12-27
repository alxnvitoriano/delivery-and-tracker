import { randomUUID } from 'node:crypto'
import type { AuthConfig } from '../config/env.js'
import { FINAL_STATUSES, ORDER_STATUSES } from '../enums/OrderStatus.js'
import { UserRole } from '../enums/UserRole.js'
import { Errors } from '../errors/AppError.js'
import type { AccountRepository } from '../repositories/AccountRepository.js'
import type { AddressRepository } from '../repositories/AddressRepository.js'
import type { OrderDetails, OrderRepository } from '../repositories/OrderRepository.js'
import type { PasswordResetTokenRepository } from '../repositories/PasswordResetTokenRepository.js'
import type { RefreshTokenRepository } from '../repositories/RefreshTokenRepository.js'
import type { ReviewRepository } from '../repositories/ReviewRepository.js'
import type { UserRepository } from '../repositories/UserRepository.js'
import type { AuthUser, PublicUser, UserWithProfile } from '../types/auth.js'
import type { PublicAddress } from '../types/address.js'
import type { PublicOrder } from '../types/order.js'
import { toPublicAddress } from '../utils/addressMapper.js'
import { toPublicOrder } from '../utils/orderMapper.js'
import { toOwnReview, type OwnReview } from '../utils/reviewMapper.js'
import { toPublicUser } from '../utils/userMapper.js'
import type { Clock } from '../utils/clock.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import { generateOpaqueToken, hashToken } from '../utils/token.js'
import type {
    ChangePasswordInput,
    DeleteAccountInput,
    LoginInput,
    NewAccountInput,
    ResetPasswordInput,
} from '../validators/auth.validator.js'
import type { PartnerSignupInput } from '../validators/partner.validator.js'
import type { StoreSignupInput } from '../validators/store.validator.js'
import type { MailService } from './MailService.js'
import type { StoreNotifier } from './StoreNotifier.js'
import type { TokenService } from './TokenService.js'
import type { UserService } from './UserService.js'

export interface AuthServiceDeps {
    users: UserRepository
    refreshTokens: RefreshTokenRepository
    passwordResetTokens: PasswordResetTokenRepository
    userService: UserService
    tokenService: TokenService
    mailService: MailService
    auth: AuthConfig
    // URL do front-end, base do link de redefinição de senha
    appUrl: string
    clock: Clock
    // avisa a plataforma quando uma loja se inscreve
    storeNotifier?: StoreNotifier
    // LGPD: cópia dos dados e exclusão da conta
    accounts: AccountRepository
    addresses: AddressRepository
    orders: OrderRepository
    reviews: ReviewRepository
}

// a cópia dos dados pessoais que o titular baixa em "Minha conta"
export interface AccountDataExport {
    exportedAt: Date
    account: PublicUser & { termsAcceptedAt: Date | null; termsVersion: string | null }
    addresses: PublicAddress[]
    orders: PublicOrder[]
    reviews: OwnReview[]
}

// pedidos lidos por vez na cópia dos dados
const EXPORT_PAGE_SIZE = 100
// um pedido nessas etapas ainda precisa do contato do cliente
const OPEN_ORDER_STATUSES = ORDER_STATUSES.filter((status) => !FINAL_STATUSES.includes(status))

export interface AuthSession {
    user: UserWithProfile
    accessToken: string
    accessTokenExpiresIn: number
    refreshToken: string
    refreshTokenExpiresAt: Date
}

export class AuthService {
    // Hash descartável: no login com e-mail inexistente o bcrypt roda mesmo assim,
    // para o tempo de resposta não revelar quais e-mails estão cadastrados.
    private readonly dummyHash: Promise<string>

    constructor(private readonly deps: AuthServiceDeps) {
        this.dummyHash = hashPassword(generateOpaqueToken(), deps.auth.bcryptRounds)
    }

    async register(input: NewAccountInput): Promise<AuthSession> {
        const user = await this.deps.userService.registerCustomer(input)
        return this.startSession(user)
    }

    // a loja se inscreve: o dono já entra logado no painel dela
    async registerStore(input: StoreSignupInput): Promise<AuthSession> {
        const { user, store } = await this.deps.userService.registerStoreOwner(input)
        await this.deps.storeNotifier?.signup(store, user)
        return this.startSession(user)
    }

    // o entregador se cadastra e já entra logado, para acompanhar a análise da loja
    async registerPartner(input: PartnerSignupInput): Promise<AuthSession> {
        return this.startSession(await this.deps.userService.registerDeliveryPartner(input))
    }

    async login({ email, password }: LoginInput): Promise<AuthSession> {
        const { users } = this.deps
        const now = this.deps.clock()

        const user = await users.findByEmail(email)
        if (!user) {
            await verifyPassword(password, await this.dummyHash)
            throw Errors.invalidCredentials()
        }
        if (user.lockedUntil && user.lockedUntil > now) throw Errors.accountLocked()

        if (!(await verifyPassword(password, user.password))) {
            await this.registerFailedLogin(user.id, now)
            throw Errors.invalidCredentials()
        }
        // conferido só depois da senha: quem não sabe a senha não descobre que a conta existe
        if (!user.isActive) throw Errors.userInactive()

        await users.recordSuccessfulLogin(user.id, now)
        return this.startSession({ ...user, failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now })
    }

    // Rotação: cada refresh token vale uma única vez. Reapresentar um token já
    // trocado indica roubo, e a família inteira (a sessão) é revogada.
    async refresh(rawToken: string | undefined): Promise<AuthSession> {
        if (!rawToken) throw Errors.unauthenticated()
        const { users, refreshTokens, auth } = this.deps
        const now = this.deps.clock()

        const stored = await refreshTokens.findByHash(hashToken(rawToken))
        if (!stored) throw Errors.tokenInvalid()
        if (stored.revokedAt) {
            await refreshTokens.revokeFamily(stored.familyId, now)
            throw Errors.tokenRevoked()
        }
        if (stored.expiresAt <= now) throw Errors.tokenExpired()

        const user = await users.findById(stored.userId)
        if (!user || !user.isActive) {
            await refreshTokens.revokeFamily(stored.familyId, now)
            throw user ? Errors.userInactive() : Errors.tokenInvalid()
        }

        const nextToken = generateOpaqueToken()
        const expiresAt = new Date(now.getTime() + auth.refreshTokenTtlMs)
        const rotated = await refreshTokens.rotate(
            stored.id,
            { userId: user.id, tokenHash: hashToken(nextToken), familyId: stored.familyId, expiresAt },
            now
        )
        if (!rotated) {
            // outra requisição usou o mesmo token primeiro
            await refreshTokens.revokeFamily(stored.familyId, now)
            throw Errors.tokenRevoked()
        }
        return this.buildSession(user, nextToken, expiresAt)
    }

    // Encerra a sessão deste dispositivo. Idempotente: sem token, não faz nada.
    async logout(rawToken: string | undefined): Promise<void> {
        if (!rawToken) return
        const stored = await this.deps.refreshTokens.findByHash(hashToken(rawToken))
        if (stored) await this.deps.refreshTokens.revokeFamily(stored.familyId, this.deps.clock())
    }

    // LGPD (art. 18, II e V): a conta, os endereços e todos os pedidos, como a API os mostra
    async exportData(viewer: AuthUser): Promise<AccountDataExport> {
        const { users, addresses, orders, reviews } = this.deps
        const user = await users.findById(viewer.id)
        if (!user) throw Errors.unauthenticated()

        const placed: OrderDetails[] = []
        for (;;) {
            const page = await orders.list({ userId: user.id, skip: placed.length, take: EXPORT_PAGE_SIZE })
            placed.push(...page.items)
            if (page.items.length === 0 || placed.length >= page.total) break
        }
        return {
            exportedAt: this.deps.clock(),
            account: { ...toPublicUser(user), termsAcceptedAt: user.termsAcceptedAt, termsVersion: user.termsVersion },
            addresses: (await addresses.listByUser(user.id)).map(toPublicAddress),
            orders: placed.map((order) => toPublicOrder(order, viewer)),
            reviews: (await reviews.listByUser(user.id)).map(toOwnReview),
        }
    }

    // LGPD (art. 18, VI): o cliente exclui a própria conta, confirmando com a
    // senha. Os pedidos ficam para a loja, sem os dados pessoais (ver
    // AccountRepository). Senha errada é 400, como na troca de senha.
    async deleteAccount(userId: string, { password }: DeleteAccountInput): Promise<void> {
        const { users, orders, accounts, auth } = this.deps
        const user = await users.findById(userId)
        if (!user) throw Errors.unauthenticated()
        if (!user.isActive) throw Errors.userInactive()
        if (user.role !== UserRole.CLIENTE) throw Errors.accountManagedByPlatform()
        if (!(await verifyPassword(password, user.password))) {
            throw Errors.validation({ password: 'Senha incorreta.' })
        }

        const open = await orders.list({ userId, statuses: OPEN_ORDER_STATUSES, skip: 0, take: 1 })
        if (open.total > 0) throw Errors.accountHasActiveOrders()

        await accounts.erase({
            userId,
            passwordHash: await hashPassword(generateOpaqueToken(), auth.bcryptRounds),
            at: this.deps.clock(),
        })
    }

    getCurrentUser(userId: string): Promise<UserWithProfile> {
        return this.deps.userService.getById(userId)
    }

    // Sempre termina sem erro para o chamador: a resposta é a mesma
    // exista ou não o e-mail, e contas desativadas não recebem link.
    async forgotPassword(email: string): Promise<void> {
        const { users, passwordResetTokens, mailService, auth, appUrl } = this.deps
        const user = await users.findByEmail(email)
        if (!user || !user.isActive) return

        const now = this.deps.clock()
        await passwordResetTokens.invalidateAllForUser(user.id, now)

        const token = generateOpaqueToken()
        await passwordResetTokens.create({
            userId: user.id,
            tokenHash: hashToken(token),
            expiresAt: new Date(now.getTime() + auth.passwordResetTtlMs),
        })

        try {
            await mailService.sendPasswordReset({
                to: { name: user.name, email: user.email },
                resetUrl: `${appUrl}/reset-password?token=${encodeURIComponent(token)}`,
                expiresInMinutes: Math.round(auth.passwordResetTtlMs / 60_000),
            })
        } catch (error) {
            // uma falha no envio não pode mudar a resposta (revelaria que o e-mail existe)
            console.error('[mail] Falha ao enviar e-mail de redefinição de senha:', error)
        }
    }

    async resetPassword({ token, password }: ResetPasswordInput): Promise<void> {
        const { users, passwordResetTokens, refreshTokens, auth } = this.deps
        const now = this.deps.clock()

        const stored = await passwordResetTokens.findByHash(hashToken(token))
        if (!stored) throw Errors.resetTokenInvalid()
        if (stored.usedAt) throw Errors.resetTokenUsed()
        if (stored.expiresAt <= now) throw Errors.resetTokenExpired()
        // marca como usado antes de trocar a senha: uma segunda requisição com o mesmo token perde
        if (!(await passwordResetTokens.markUsed(stored.id, now))) throw Errors.resetTokenUsed()

        const user = await users.findById(stored.userId)
        if (!user) throw Errors.resetTokenInvalid()
        if (!user.isActive) throw Errors.userInactive()

        await users.updatePassword(user.id, await hashPassword(password, auth.bcryptRounds))
        // a senha mudou: nenhuma sessão ou link antigo continua valendo
        await passwordResetTokens.invalidateAllForUser(user.id, now)
        await refreshTokens.revokeAllForUser(user.id, now)
    }

    // Troca de senha com a sessão aberta. Todas as sessões são encerradas
    // (inclusive as de outros aparelhos) e este aparelho recebe uma nova.
    // Senha atual errada é 400, não 401: um 401 faria o front renovar a sessão.
    // Ela não conta para o bloqueio da conta (quem tem a sessão poderia bloquear
    // o dono); o limite por usuário da rota segura as tentativas.
    async changePassword(userId: string, { currentPassword, newPassword }: ChangePasswordInput): Promise<AuthSession> {
        const { users, passwordResetTokens, refreshTokens, auth } = this.deps
        const user = await users.findById(userId)
        if (!user) throw Errors.unauthenticated()
        if (!user.isActive) throw Errors.userInactive()

        if (!(await verifyPassword(currentPassword, user.password))) {
            throw Errors.validation({ currentPassword: 'Senha atual incorreta.' })
        }

        const now = this.deps.clock()
        await users.updatePassword(user.id, await hashPassword(newPassword, auth.bcryptRounds))
        await passwordResetTokens.invalidateAllForUser(user.id, now)
        await refreshTokens.revokeAllForUser(user.id, now)
        return this.startSession(await this.deps.userService.getById(user.id))
    }

    private async registerFailedLogin(userId: string, now: Date): Promise<void> {
        const { users, auth } = this.deps
        const attempts = await users.incrementFailedLogins(userId)
        if (attempts >= auth.maxFailedLoginAttempts) {
            await users.lockUntil(userId, new Date(now.getTime() + auth.lockoutDurationMs))
        }
    }

    private async startSession(user: UserWithProfile): Promise<AuthSession> {
        const refreshToken = generateOpaqueToken()
        const expiresAt = new Date(this.deps.clock().getTime() + this.deps.auth.refreshTokenTtlMs)
        await this.deps.refreshTokens.create({
            userId: user.id,
            tokenHash: hashToken(refreshToken),
            familyId: randomUUID(), // uma família por login
            expiresAt,
        })
        return this.buildSession(user, refreshToken, expiresAt)
    }

    private buildSession(user: UserWithProfile, refreshToken: string, refreshTokenExpiresAt: Date): AuthSession {
        const { tokenService } = this.deps
        return {
            user,
            accessToken: tokenService.signAccessToken(user),
            accessTokenExpiresIn: tokenService.accessTokenTtlSeconds,
            refreshToken,
            refreshTokenExpiresAt,
        }
    }
}

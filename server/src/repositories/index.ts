import type { PrismaClient } from '../generated/prisma/client.js'
import { PrismaAccountRepository, type AccountRepository } from './AccountRepository.js'
import { PrismaAddressRepository, type AddressRepository } from './AddressRepository.js'
import { PrismaOptionGroupRepository, type OptionGroupRepository } from './OptionGroupRepository.js'
import { PrismaOrderRepository, type OrderRepository } from './OrderRepository.js'
import { PrismaPasswordResetTokenRepository, type PasswordResetTokenRepository } from './PasswordResetTokenRepository.js'
import { PrismaPaymentAccountRepository, type PaymentAccountRepository } from './PaymentAccountRepository.js'
import { PrismaProductRepository, type ProductRepository } from './ProductRepository.js'
import { PrismaPushSubscriptionRepository, type PushSubscriptionRepository } from './PushSubscriptionRepository.js'
import { PrismaRateLimitRepository, type RateLimitRepository } from './RateLimitRepository.js'
import { PrismaRefreshTokenRepository, type RefreshTokenRepository } from './RefreshTokenRepository.js'
import { PrismaReviewRepository, type ReviewRepository } from './ReviewRepository.js'
import { PrismaStoreRepository, type StoreRepository } from './StoreRepository.js'
import { PrismaUserRepository, type UserRepository } from './UserRepository.js'

export interface Repositories {
    users: UserRepository
    refreshTokens: RefreshTokenRepository
    passwordResetTokens: PasswordResetTokenRepository
    products: ProductRepository
    // adicionais dos produtos
    optionGroups: OptionGroupRepository
    addresses: AddressRepository
    orders: OrderRepository
    // contas do Mercado Pago em que as lojas recebem online
    paymentAccounts: PaymentAccountRepository
    reviews: ReviewRepository
    store: StoreRepository
    // exclusão da conta a pedido do titular
    accounts: AccountRepository
    // aparelhos que recebem as notificações do painel
    pushSubscriptions: PushSubscriptionRepository
    // contagens dos limites de requisições (login, cadastro...), compartilhadas entre as instâncias
    rateLimits: RateLimitRepository
}

export const createPrismaRepositories = (prisma: PrismaClient): Repositories => ({
    users: new PrismaUserRepository(prisma),
    refreshTokens: new PrismaRefreshTokenRepository(prisma),
    passwordResetTokens: new PrismaPasswordResetTokenRepository(prisma),
    products: new PrismaProductRepository(prisma),
    optionGroups: new PrismaOptionGroupRepository(prisma),
    addresses: new PrismaAddressRepository(prisma),
    orders: new PrismaOrderRepository(prisma),
    paymentAccounts: new PrismaPaymentAccountRepository(prisma),
    reviews: new PrismaReviewRepository(prisma),
    store: new PrismaStoreRepository(prisma),
    accounts: new PrismaAccountRepository(prisma),
    pushSubscriptions: new PrismaPushSubscriptionRepository(prisma),
    rateLimits: new PrismaRateLimitRepository(prisma),
})

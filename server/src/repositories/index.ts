import type { PrismaClient } from '../generated/prisma/client.js'
import { PrismaPasswordResetTokenRepository, type PasswordResetTokenRepository } from './PasswordResetTokenRepository.js'
import { PrismaRefreshTokenRepository, type RefreshTokenRepository } from './RefreshTokenRepository.js'
import { PrismaUserRepository, type UserRepository } from './UserRepository.js'

export interface Repositories {
    users: UserRepository
    refreshTokens: RefreshTokenRepository
    passwordResetTokens: PasswordResetTokenRepository
}

export const createPrismaRepositories = (prisma: PrismaClient): Repositories => ({
    users: new PrismaUserRepository(prisma),
    refreshTokens: new PrismaRefreshTokenRepository(prisma),
    passwordResetTokens: new PrismaPasswordResetTokenRepository(prisma),
})

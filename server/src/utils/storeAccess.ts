import { UserRole } from '../enums/UserRole.js'
import { Errors } from '../errors/AppError.js'
import type { AuthUser } from '../types/auth.js'

export const STORE_NOT_FOUND_MESSAGE = 'Loja não encontrada.'

// Regra única do painel das lojas: o ADMIN da plataforma cuida de qualquer loja;
// o LOJISTA só da dele. Recurso de outra loja responde como inexistente (404),
// para não revelar que existe.
export const managesStore = (viewer: AuthUser | undefined, storeId: string): boolean =>
    viewer?.role === UserRole.ADMIN || (viewer?.role === UserRole.LOJISTA && viewer.storeId === storeId)

// A loja de uma lista do painel. O LOJISTA sempre vê a dele, e pedir outra é
// 404; o ADMIN vê a que pediu, ou todas (undefined).
export const panelStoreScope = (viewer: AuthUser, requested: string | undefined): string | undefined => {
    if (viewer.role === UserRole.ADMIN) return requested
    if (viewer.role === UserRole.LOJISTA && viewer.storeId !== null) {
        if (requested === undefined || requested === viewer.storeId) return viewer.storeId
    }
    throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
}

import type { AuthSession, User } from '../types'
import { endSession, request, startSession } from './api'

// Chamadas de /api/auth. Login e cadastro abrem a sessão no cliente HTTP;
// quem guarda o usuário logado para as telas é o AuthContext.

export interface RegisterInput {
    name: string
    email: string
    password: string
    phone?: string
}

// inscrição de uma loja: cria a loja (aguardando aprovação) e o login do dono
export interface StoreSignupInput {
    storeName: string
    storePhone?: string
    name: string
    email: string
    password: string
    phone: string
}

export const login = async (email: string, password: string): Promise<User> => {
    const session = await request<AuthSession>('/auth/login', {
        method: 'POST',
        body: { email, password },
        skipRefresh: true,
    })
    startSession(session)
    return session.user
}

export const register = async (input: RegisterInput): Promise<User> => {
    const session = await request<AuthSession>('/auth/register', {
        method: 'POST',
        body: input,
        skipRefresh: true,
    })
    startSession(session)
    return session.user
}

// o dono já sai logado, como lojista da loja nova
export const registerStore = async (input: StoreSignupInput): Promise<User> => {
    const session = await request<AuthSession>('/auth/register-store', {
        method: 'POST',
        body: input,
        skipRefresh: true,
    })
    startSession(session)
    return session.user
}

// Mesmo se o server não responder, a sessão acaba neste navegador
export const logout = async () => {
    try {
        await request('/auth/logout', { method: 'POST', skipRefresh: true })
    } finally {
        endSession()
    }
}

export const requestPasswordReset = async (email: string) => {
    const data = await request<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email },
        skipRefresh: true,
    })
    return data.message
}

export const resetPassword = async (token: string, password: string) => {
    const data = await request<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: { token, password },
        skipRefresh: true,
    })
    // o server encerra todas as sessões ao trocar a senha
    endSession()
    return data.message
}

// Com a sessão aberta. O server encerra todas as sessões (as de outros
// aparelhos também) e devolve uma nova para este navegador.
export const changePassword = async (
    currentPassword: string,
    newPassword: string
): Promise<User> => {
    const session = await request<AuthSession>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
    })
    startSession(session)
    return session.user
}

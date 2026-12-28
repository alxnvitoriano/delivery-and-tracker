import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '../types'
import { hasSessionHint, refreshSession, setSessionListener } from '../services/api'
import * as authApi from '../services/auth'
import { forgetPushSubscription } from '../utils/push'
import { AuthContext, type AuthStatus } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null)
    // sem a marca de login neste navegador, não há sessão para restaurar
    const [restoring, setRestoring] = useState(hasSessionHint)

    // o cliente HTTP avisa quando renova a sessão sozinho ou quando ela acaba
    useEffect(() => {
        setSessionListener(setUser)
        return () => setSessionListener(null)
    }, [])

    // ao abrir o site, troca o cookie de refresh por um access token novo
    useEffect(() => {
        if (!restoring) return
        refreshSession()
            .catch(() => null) // server fora do ar: segue como visitante
            .finally(() => setRestoring(false))
    }, [restoring])

    const login = useCallback(async (email: string, password: string) => {
        const loggedUser = await authApi.login(email, password)
        setUser(loggedUser)
        return loggedUser
    }, [])

    const register = useCallback(async (input: authApi.RegisterInput) => {
        const newUser = await authApi.register(input)
        setUser(newUser)
        return newUser
    }, [])

    const registerStore = useCallback(async (input: authApi.StoreSignupInput) => {
        const owner = await authApi.registerStore(input)
        setUser(owner)
        return owner
    }, [])

    const registerPartner = useCallback(async (input: authApi.PartnerSignupInput) => {
        const partner = await authApi.registerPartner(input)
        setUser(partner)
        return partner
    }, [])

    // a sessão acaba neste navegador mesmo se o server não responder
    const logout = useCallback(async () => {
        // aparelho compartilhado: a próxima conta não recebe os pedidos desta
        await forgetPushSubscription()
        await authApi.logout().catch(() => undefined)
        setUser(null)
    }, [])

    const updateUser = useCallback((next: User) => setUser(next), [])

    const status: AuthStatus = restoring ? 'loading' : user ? 'authenticated' : 'anonymous'

    const value = useMemo(
        () => ({
            user,
            status,
            login,
            register,
            registerStore,
            registerPartner,
            logout,
            updateUser,
        }),
        [user, status, login, register, registerStore, registerPartner, logout, updateUser]
    )

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

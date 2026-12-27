import { createContext, useContext } from 'react'
import type { User, UserRole } from '../types'
import type {
    PartnerSignupInput,
    RegisterInput,
    StoreSignupInput,
} from '../services/auth'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

export interface AuthContextType {
    user: User | null
    // 'loading' enquanto a sessão salva no cookie está sendo restaurada
    status: AuthStatus
    login: (email: string, password: string) => Promise<User>
    register: (input: RegisterInput) => Promise<User>
    // inscrição de loja: o dono entra logado como lojista
    registerStore: (input: StoreSignupInput) => Promise<User>
    // cadastro de entregador: entra logado, com o cadastro em análise
    registerPartner: (input: PartnerSignupInput) => Promise<User>
    logout: () => Promise<void>
    // troca o usuário da sessão pelo que a API devolveu depois de uma mudança
    // (a disponibilidade do entregador, por exemplo)
    updateUser: (user: User) => void
}

// Fica fora do AuthContext.tsx para o Fast Refresh do Vite, que só recarrega
// sem perder estado arquivos .tsx que exportam apenas componentes.
export const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function useAuth() {
    const context = useContext(AuthContext)
    if (!context) throw new Error('useAuth must be used within AuthProvider')
    return context
}

// Página inicial de cada papel, para onde vai quem acabou de entrar
export const homePathFor = (role: UserRole) => {
    if (role === 'ADMIN') return '/admin'
    if (role === 'LOJISTA') return '/painel'
    if (role === 'ENTREGADOR') return '/delivery'
    return '/'
}

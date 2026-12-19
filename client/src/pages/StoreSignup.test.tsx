import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import { AuthContext, type AuthContextType } from '../context/useAuth'
import { ApiError } from '../services/api'
import StoreSignup from './StoreSignup'

// Inscrição pública da loja (pages/StoreSignup.tsx): manda os dados para o
// registerStore do AuthContext e mostra nos campos os erros da API.

const customer: User = {
    id: 'u1',
    name: 'Ana Souza',
    email: 'ana@teste.com',
    role: 'CLIENTE',
    isActive: true,
    phone: '',
    avatar: '',
    lastLoginAt: null,
    createdAt: '',
    updatedAt: '',
    deliveryPartner: null,
    storeManager: null,
}

let registerStore: ReturnType<typeof vi.fn<AuthContextType['registerStore']>>
let logout: ReturnType<typeof vi.fn<AuthContextType['logout']>>

const renderPage = (user: User | null = null) => {
    registerStore = vi.fn<AuthContextType['registerStore']>()
    logout = vi.fn<AuthContextType['logout']>().mockResolvedValue()
    const auth: AuthContextType = {
        user,
        status: user ? 'authenticated' : 'anonymous',
        login: vi.fn(),
        register: vi.fn(),
        registerStore,
        logout,
        updateUser: vi.fn(),
    }
    return render(
        <MemoryRouter>
            <AuthContext.Provider value={auth}>
                <StoreSignup />
            </AuthContext.Provider>
        </MemoryRouter>
    )
}

const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })

const fillForm = () => {
    type('Nome da loja', '  Pastelaria da Rua ')
    type('Seu nome', 'Carla Dona')
    type('Seu telefone', '(73) 98888-1111')
    type('E-mail', ' carla@pastelaria.com ')
    type('Senha', 'Senha1234')
}

describe('Inscrição da loja', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('envia os dados sem espaços nas pontas; telefone da loja vazio fica de fora', async () => {
        renderPage()
        registerStore.mockResolvedValue({ ...customer, role: 'LOJISTA' })
        fillForm()
        fireEvent.click(screen.getByText('Inscrever a loja'))

        await waitFor(() => expect(registerStore).toHaveBeenCalled())
        expect(registerStore).toHaveBeenCalledWith({
            storeName: 'Pastelaria da Rua',
            storePhone: undefined,
            name: 'Carla Dona',
            email: 'carla@pastelaria.com',
            phone: '(73) 98888-1111',
            password: 'Senha1234',
        })
    })

    it('mostra no campo o erro que a API devolve', async () => {
        renderPage()
        registerStore.mockRejectedValue(
            new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', {
                phone: 'Telefone inválido.',
            })
        )
        fillForm()
        fireEvent.click(screen.getByText('Inscrever a loja'))

        expect(await screen.findByText('Telefone inválido.')).toBeTruthy()
        expect(
            screen.getByLabelText('Seu telefone').getAttribute('aria-invalid')
        ).toBe('true')
    })

    it('quem já está logado (como cliente) precisa sair antes de inscrever a loja', () => {
        renderPage(customer)

        expect(screen.queryByText('Inscrever a loja')).toBeNull()
        fireEvent.click(screen.getByText('Sair e inscrever a loja'))
        expect(logout).toHaveBeenCalled()
    })
})

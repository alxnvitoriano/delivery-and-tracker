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
        registerPartner: vi.fn(),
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
    type('Categoria', 'restaurantes')
    type('Seu nome', 'Carla Dona')
    type('Seu telefone', '(73) 98888-1111')
    type('E-mail', ' carla@pastelaria.com ')
    type('Senha', 'Senha1234')
    fireEvent.click(screen.getByRole('checkbox'))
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
            storeCategory: 'restaurantes',
            storePhone: undefined,
            name: 'Carla Dona',
            email: 'carla@pastelaria.com',
            phone: '(73) 98888-1111',
            password: 'Senha1234',
            acceptTerms: true,
        })
    })

    it('sem marcar o aceite dos termos, não envia', async () => {
        renderPage()
        fillForm()
        // desmarca o aceite
        fireEvent.click(screen.getByRole('checkbox'))
        fireEvent.click(screen.getByText('Inscrever a loja'))

        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(registerStore).not.toHaveBeenCalled()
        expect(
            screen
                .getByRole('link', { name: 'Termos de Uso' })
                .getAttribute('href')
        ).toBe('/termos')
        expect(
            screen
                .getByRole('link', { name: 'Política de Privacidade' })
                .getAttribute('href')
        ).toBe('/privacidade')
    })

    it('oferece só restaurantes, lanchonetes e açaiterias', () => {
        renderPage()
        const { options } = screen.getByLabelText(
            'Categoria'
        ) as HTMLSelectElement
        expect([...options].map((option) => option.text)).toEqual([
            'Selecione uma categoria',
            'Restaurantes',
            'Lanchonetes',
            'Açaiterias',
        ])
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

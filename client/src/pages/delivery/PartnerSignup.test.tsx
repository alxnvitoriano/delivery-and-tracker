import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShowcaseStore, User } from '../../types'
import { AuthContext, type AuthContextType } from '../../context/useAuth'
import { ApiError } from '../../services/api'
import { getPartnerInvite, listShowcaseStores } from '../../services/stores'
import PartnerSignup from './PartnerSignup'

// Cadastro público do entregador: loja da lista ou do convite, documentos conforme
// o veículo e os erros da API nos campos.

vi.mock('../../services/stores', () => ({
    getPartnerInvite: vi.fn(),
    listShowcaseStores: vi.fn(),
}))

const account = (role: User['role']): User => ({
    id: 'u1',
    name: 'João Moto',
    email: 'joao@teste.com',
    role,
    isActive: true,
    phone: '',
    avatar: '',
    lastLoginAt: null,
    createdAt: '',
    updatedAt: '',
    deliveryPartner: null,
    storeManager: null,
})

let registerPartner: ReturnType<
    typeof vi.fn<AuthContextType['registerPartner']>
>

const renderPage = (search = '', user: User | null = null) => {
    registerPartner = vi.fn<AuthContextType['registerPartner']>()
    const auth: AuthContextType = {
        user,
        status: user ? 'authenticated' : 'anonymous',
        login: vi.fn(),
        register: vi.fn(),
        registerStore: vi.fn(),
        registerPartner,
        logout: vi.fn(),
        updateUser: vi.fn(),
    }
    return render(
        <MemoryRouter initialEntries={[`/cadastrar-entregador${search}`]}>
            <AuthContext.Provider value={auth}>
                <Routes>
                    <Route
                        path="/cadastrar-entregador"
                        element={<PartnerSignup />}
                    />
                    <Route
                        path="/delivery"
                        element={<p>app do entregador</p>}
                    />
                </Routes>
            </AuthContext.Provider>
        </MemoryRouter>
    )
}

const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })

const fillForm = () => {
    type('Nome completo', ' João Moto ')
    type('Telefone', '(73) 98888-0000')
    type('CPF', '52998224725')
    type('Número da CNH', '12345678900')
    type('Placa', 'abc-1d23')
    type('E-mail', ' joao@teste.com ')
    type('Senha', 'Senha1234')
    fireEvent.click(screen.getByRole('checkbox'))
}

const submit = () => fireEvent.click(screen.getByText('Enviar cadastro'))

describe('cadastro do entregador', () => {
    beforeEach(() => {
        vi.mocked(listShowcaseStores).mockResolvedValue([
            { slug: 'del-lanches', name: 'Del Lanches' } as ShowcaseStore,
        ])
        vi.mocked(getPartnerInvite).mockResolvedValue({
            slug: 'del-lanches',
            name: 'Del Lanches',
        })
    })

    it('escolhe a loja na lista e envia os documentos', async () => {
        renderPage()
        await screen.findByLabelText('Loja')
        registerPartner.mockResolvedValue(account('ENTREGADOR'))
        type('Loja', 'del-lanches')
        fillForm()
        submit()

        await waitFor(() =>
            expect(registerPartner).toHaveBeenCalledWith({
                name: 'João Moto',
                phone: '(73) 98888-0000',
                vehicleType: 'bike',
                cpf: '529.982.247-25',
                cnh: '12345678900',
                plate: 'ABC1D23',
                email: 'joao@teste.com',
                password: 'Senha1234',
                storeSlug: 'del-lanches',
                acceptTerms: true,
            })
        )
    })

    it('o convite já traz a loja, sem a lista', async () => {
        renderPage('?loja=del-lanches')
        expect(await screen.findByText('Del Lanches')).toBeTruthy()
        expect(screen.queryByLabelText('Loja')).toBeNull()
        expect(listShowcaseStores).not.toHaveBeenCalled()

        registerPartner.mockResolvedValue(account('ENTREGADOR'))
        fillForm()
        submit()
        await waitFor(() =>
            expect(registerPartner.mock.calls[0]?.[0].storeSlug).toBe(
                'del-lanches'
            )
        )
    })

    it('convite de loja fora do ar: avisa e mostra a lista', async () => {
        vi.mocked(getPartnerInvite).mockRejectedValue(
            new ApiError(404, 'NOT_FOUND', 'Loja não encontrada.')
        )
        renderPage('?loja=antiga')
        expect(await screen.findByLabelText('Loja')).toBeTruthy()
        expect(screen.getByRole('status').textContent).toContain(
            'Este convite não vale mais'
        )
    })

    it('de bicicleta, não pede CNH nem placa', async () => {
        renderPage('?loja=del-lanches')
        await screen.findByText('Del Lanches')
        type('Veículo', 'bicycle')
        expect(screen.queryByLabelText('Número da CNH')).toBeNull()
        expect(screen.queryByLabelText('Placa')).toBeNull()
    })

    it('sem o aceite dos termos, não envia', async () => {
        renderPage('?loja=del-lanches')
        await screen.findByText('Del Lanches')
        fillForm()
        fireEvent.click(screen.getByRole('checkbox'))
        submit()
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(registerPartner).not.toHaveBeenCalled()
    })

    it('mostra no campo o erro da API', async () => {
        renderPage('?loja=del-lanches')
        await screen.findByText('Del Lanches')
        registerPartner.mockRejectedValue(
            new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', {
                cpf: 'CPF inválido.',
            })
        )
        fillForm()
        submit()
        expect(await screen.findByText('CPF inválido.')).toBeTruthy()
        expect(screen.getByLabelText('CPF').getAttribute('aria-invalid')).toBe(
            'true'
        )
    })

    it('entregador logado vai para o app; outra conta precisa sair', async () => {
        renderPage('', account('ENTREGADOR'))
        expect(await screen.findByText('app do entregador')).toBeTruthy()

        renderPage('', account('CLIENTE'))
        expect(screen.getByText('Sair e me cadastrar')).toBeTruthy()
        expect(screen.queryByText('Enviar cadastro')).toBeNull()
    })
})

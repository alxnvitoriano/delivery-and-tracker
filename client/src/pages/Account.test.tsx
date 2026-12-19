import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import { AuthContext, type AuthContextType } from '../context/useAuth'
import { ApiError } from '../services/api'
import { changePassword } from '../services/auth'
import { updateMyProfile } from '../services/users'
import Account from './Account'

vi.mock('../services/users', () => ({ updateMyProfile: vi.fn() }))
vi.mock('../services/auth', () => ({ changePassword: vi.fn() }))

const user: User = {
    id: 'u1',
    name: 'Ana Souza',
    email: 'ana@teste.com',
    role: 'CLIENTE',
    isActive: true,
    phone: '(33) 99999-0000',
    avatar: '',
    lastLoginAt: null,
    createdAt: '',
    updatedAt: '',
    deliveryPartner: null,
    storeManager: null,
}

let updateUser: ReturnType<typeof vi.fn<AuthContextType['updateUser']>>

const renderAccount = (current: User = user) => {
    updateUser = vi.fn<AuthContextType['updateUser']>()
    const auth: AuthContextType = {
        user: current,
        status: 'authenticated',
        login: vi.fn(),
        register: vi.fn(),
        registerStore: vi.fn(),
        logout: vi.fn(),
        updateUser,
    }
    return render(
        <MemoryRouter>
            <AuthContext.Provider value={auth}>
                <Account />
            </AuthContext.Provider>
        </MemoryRouter>
    )
}

const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('Minha conta', () => {
    beforeEach(() => {
        vi.mocked(updateMyProfile).mockReset()
        vi.mocked(changePassword).mockReset()
    })

    it('mostra o papel, o e-mail só para leitura e os dados atuais', () => {
        renderAccount({ ...user, role: 'ENTREGADOR' })

        expect(screen.getByText('Entregador · ana@teste.com')).toBeTruthy()
        const email = screen.getByLabelText('E-mail') as HTMLInputElement
        expect(email.readOnly).toBe(true)
        expect(email.getAttribute('aria-describedby')).toBeTruthy()
        expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe(
            'Ana Souza'
        )
        expect(
            (screen.getByLabelText('Telefone') as HTMLInputElement).value
        ).toBe('(33) 99999-0000')
    })

    it('salva só o que mudou e atualiza o usuário da sessão', async () => {
        const saved = { ...user, name: 'Ana Maria Souza' }
        vi.mocked(updateMyProfile).mockResolvedValue(saved)
        renderAccount()

        type('Nome', ' Ana  Maria Souza ')
        fireEvent.click(screen.getByRole('button', { name: 'Salvar dados' }))

        await waitFor(() => expect(updateUser).toHaveBeenCalledWith(saved))
        expect(updateMyProfile).toHaveBeenCalledWith({
            name: 'Ana Maria Souza',
        })
    })

    it('não chama a API com dados inválidos e mostra o erro no campo', () => {
        renderAccount()

        type('Telefone', '')
        fireEvent.click(screen.getByRole('button', { name: 'Salvar dados' }))

        expect(
            screen.getByText('Informe um telefone para contato.')
        ).toBeTruthy()
        expect(
            screen.getByLabelText('Telefone').getAttribute('aria-invalid')
        ).toBe('true')
        expect(updateMyProfile).not.toHaveBeenCalled()
    })

    const fillPasswords = (
        current: string,
        next: string,
        confirmation = next
    ) => {
        type('Senha atual', current)
        type('Nova senha', next)
        type('Confirme a nova senha', confirmation)
        fireEvent.click(screen.getByRole('button', { name: 'Trocar senha' }))
    }

    it('troca a senha, guarda a sessão nova e limpa o formulário', async () => {
        vi.mocked(changePassword).mockResolvedValue(user)
        renderAccount()

        fillPasswords('Antiga123', 'NovaSenha456')

        await waitFor(() => expect(updateUser).toHaveBeenCalledWith(user))
        expect(changePassword).toHaveBeenCalledWith('Antiga123', 'NovaSenha456')
        expect(
            (screen.getByLabelText('Senha atual') as HTMLInputElement).value
        ).toBe('')
    })

    it('senha atual errada aparece no campo, vinda da API', async () => {
        vi.mocked(changePassword).mockRejectedValue(
            new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', {
                currentPassword: 'Senha atual incorreta.',
            })
        )
        renderAccount()

        fillPasswords('Errada123', 'NovaSenha456')

        expect(await screen.findByText('Senha atual incorreta.')).toBeTruthy()
        expect(updateUser).not.toHaveBeenCalled()
        // a senha digitada continua lá para corrigir
        expect(
            (screen.getByLabelText('Nova senha') as HTMLInputElement).value
        ).toBe('NovaSenha456')
    })

    it('confirmação diferente não chega à API', () => {
        renderAccount()

        fillPasswords('Antiga123', 'NovaSenha456', 'NovaSenha457')

        expect(screen.getByText('As senhas não conferem.')).toBeTruthy()
        expect(changePassword).not.toHaveBeenCalled()
    })
})

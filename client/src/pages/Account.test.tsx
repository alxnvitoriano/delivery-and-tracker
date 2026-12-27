import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../types'
import { AuthContext, type AuthContextType } from '../context/useAuth'
import { ApiError } from '../services/api'
import { changePassword, deleteMyAccount, getMyData } from '../services/auth'
import { updateMyProfile, updateMyRegistration } from '../services/users'
import { downloadJson } from '../utils/account'
import Account from './Account'

vi.mock('../services/users', () => ({
    updateMyProfile: vi.fn(),
    updateMyRegistration: vi.fn(),
}))
vi.mock('../services/auth', () => ({
    changePassword: vi.fn(),
    getMyData: vi.fn(),
    deleteMyAccount: vi.fn(),
}))
// o arquivo baixado: só confere o nome e o conteúdo
vi.mock('../utils/account', async (original) => ({
    ...(await original<typeof import('../utils/account')>()),
    downloadJson: vi.fn(),
}))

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
let logout: ReturnType<typeof vi.fn<AuthContextType['logout']>>

const renderAccount = (current: User = user) => {
    updateUser = vi.fn<AuthContextType['updateUser']>()
    logout = vi.fn<AuthContextType['logout']>().mockResolvedValue(undefined)
    const auth: AuthContextType = {
        user: current,
        status: 'authenticated',
        login: vi.fn(),
        register: vi.fn(),
        registerStore: vi.fn(),
        registerPartner: vi.fn(),
        logout,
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

    it('o telefone mudado no cadastro de entregador aparece nos dados pessoais', async () => {
        const partner: User = {
            ...user,
            role: 'ENTREGADOR',
            deliveryPartner: {
                id: 'd1',
                storeId: 's1',
                vehicleType: 'bicycle',
                isAvailable: false,
                status: 'APPROVED',
                statusReason: '',
                statusChangedAt: null,
                cpf: '52998224725',
                cnh: null,
                plate: null,
            },
        }
        const phone = '(73) 97777-0000'
        vi.mocked(updateMyRegistration).mockResolvedValue({ ...partner, phone })
        // como no app: updateUser troca o usuário da sessão
        const Session = () => {
            const [current, setCurrent] = useState(partner)
            const auth = { user: current, updateUser: setCurrent }
            return (
                <MemoryRouter>
                    <AuthContext.Provider
                        value={auth as unknown as AuthContextType}
                    >
                        <Account />
                    </AuthContext.Provider>
                </MemoryRouter>
            )
        }
        render(<Session />)

        fireEvent.click(screen.getByText('Atualizar veículo e documentos'))
        const [, inModal] = screen.getAllByLabelText('Telefone')
        fireEvent.change(inModal, { target: { value: phone } })
        fireEvent.click(screen.getByText('Enviar cadastro'))

        await waitFor(() =>
            expect(screen.queryByText('Enviar cadastro')).toBeNull()
        )
        expect(
            (screen.getByLabelText('Telefone') as HTMLInputElement).value
        ).toBe(phone)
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

describe('Minha conta: privacidade e dados', () => {
    beforeEach(() => {
        vi.mocked(getMyData).mockReset()
        vi.mocked(deleteMyAccount).mockReset()
        vi.mocked(downloadJson).mockReset()
    })

    it('baixa a cópia dos dados num arquivo .json', async () => {
        vi.mocked(getMyData).mockResolvedValue({ account: { id: 'u1' } })
        renderAccount()
        fireEvent.click(screen.getByText('Baixar meus dados'))

        await waitFor(() => expect(downloadJson).toHaveBeenCalled())
        const [fileName, data] = vi.mocked(downloadJson).mock.calls[0]!
        expect(fileName).toMatch(
            /^meus-dados-mucurifood-\d{4}-\d{2}-\d{2}\.json$/
        )
        expect(data).toEqual({ account: { id: 'u1' } })
    })

    it('exclui a conta com a senha e encerra a sessão', async () => {
        vi.mocked(deleteMyAccount).mockResolvedValue(undefined)
        renderAccount()
        fireEvent.click(screen.getByText('Excluir minha conta'))
        type('Sua senha', 'Senha123')
        fireEvent.click(screen.getByText('Excluir conta'))

        await waitFor(() => expect(logout).toHaveBeenCalled())
        expect(deleteMyAccount).toHaveBeenCalledWith('Senha123')
    })

    it('senha errada ou pedido em andamento: mostra o motivo e não sai', async () => {
        vi.mocked(deleteMyAccount).mockRejectedValueOnce(
            new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', {
                password: 'Senha incorreta.',
            })
        )
        renderAccount()
        fireEvent.click(screen.getByText('Excluir minha conta'))
        type('Sua senha', 'Errada123')
        fireEvent.click(screen.getByText('Excluir conta'))
        expect(await screen.findByText('Senha incorreta.')).toBeTruthy()

        vi.mocked(deleteMyAccount).mockRejectedValueOnce(
            new ApiError(
                409,
                'ACTIVE_ORDERS',
                'Você tem um pedido em andamento.'
            )
        )
        type('Sua senha', 'Senha123')
        fireEvent.click(screen.getByText('Excluir conta'))
        expect(
            await screen.findByText('Você tem um pedido em andamento.')
        ).toBeTruthy()
        expect(logout).not.toHaveBeenCalled()
    })

    it('loja e entregador não excluem a conta por aqui', () => {
        renderAccount({ ...user, role: 'LOJISTA' })
        expect(screen.getByText('Baixar meus dados')).toBeTruthy()
        expect(screen.queryByText('Excluir minha conta')).toBeNull()
    })
})

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeliveryProfile, User } from '../../types'
import { AuthContext, type AuthContextType } from '../../context/useAuth'
import { getMe } from '../../services/auth'
import { updateMyRegistration } from '../../services/users'
import DeliveryLayout from './DeliveryLayout'

// O que o entregador vê conforme a situação do cadastro: em análise ou recusado,
// só o cadastro; aprovado, as entregas.

vi.mock('../../services/auth', () => ({ getMe: vi.fn() }))
vi.mock('../../services/users', () => ({ updateMyRegistration: vi.fn() }))

const partner = (changes: Partial<DeliveryProfile> = {}): User => ({
    id: 'u1',
    name: 'João Moto',
    email: 'joao@teste.com',
    role: 'ENTREGADOR',
    isActive: true,
    phone: '(73) 98888-0000',
    avatar: '',
    lastLoginAt: null,
    createdAt: '',
    updatedAt: '',
    deliveryPartner: {
        id: 'd1',
        storeId: 's1',
        vehicleType: 'bike',
        isAvailable: false,
        status: 'PENDING',
        statusReason: '',
        statusChangedAt: null,
        cpf: '52998224725',
        cnh: '12345678900',
        plate: 'ABC1D23',
        ...changes,
    },
    storeManager: null,
})

let updateUser: ReturnType<typeof vi.fn<AuthContextType['updateUser']>>

const renderLayout = (user: User) => {
    updateUser = vi.fn<AuthContextType['updateUser']>()
    const auth: AuthContextType = {
        user,
        status: 'authenticated',
        login: vi.fn(),
        register: vi.fn(),
        registerStore: vi.fn(),
        registerPartner: vi.fn(),
        logout: vi.fn(),
        updateUser,
    }
    return render(
        <MemoryRouter initialEntries={['/delivery']}>
            <AuthContext.Provider value={auth}>
                <Routes>
                    <Route
                        path="/delivery"
                        element={<DeliveryLayout />}
                    >
                        <Route
                            index
                            element={<p>lista de entregas</p>}
                        />
                    </Route>
                </Routes>
            </AuthContext.Provider>
        </MemoryRouter>
    )
}

describe('app do entregador conforme o cadastro', () => {
    afterEach(() => {
        vi.useRealTimers()
    })

    it('em análise: mostra os dados enviados e nada de entregas', () => {
        renderLayout(partner())
        expect(screen.getByText('Cadastro em análise')).toBeTruthy()
        expect(screen.getByText('529.982.247-25')).toBeTruthy()
        expect(screen.getByText('ABC1D23')).toBeTruthy()
        expect(screen.queryByText('lista de entregas')).toBeNull()
    })

    it('recusado: mostra o motivo e reenvia corrigido', async () => {
        const saved = partner({ plate: 'XYZ1234' })
        vi.mocked(updateMyRegistration).mockResolvedValue(saved)
        renderLayout(
            partner({ status: 'REJECTED', statusReason: 'Placa ilegível' })
        )
        expect(screen.getByText('Placa ilegível')).toBeTruthy()

        fireEvent.click(screen.getByText('Corrigir e enviar de novo'))
        fireEvent.change(screen.getByLabelText('Placa'), {
            target: { value: 'xyz1234' },
        })
        fireEvent.click(screen.getByText('Enviar cadastro'))

        await waitFor(() => expect(updateUser).toHaveBeenCalledWith(saved))
        expect(updateMyRegistration).toHaveBeenCalledWith({
            name: 'João Moto',
            phone: '(73) 98888-0000',
            vehicleType: 'bike',
            cpf: '529.982.247-25',
            cnh: '12345678900',
            plate: 'XYZ1234',
        })
    })

    it('a aprovação da loja aparece sozinha', async () => {
        vi.useFakeTimers()
        const approved = partner({ status: 'APPROVED' })
        vi.mocked(getMe).mockResolvedValue(approved)
        renderLayout(partner())

        await act(() => vi.advanceTimersByTimeAsync(30_000))
        expect(updateUser).toHaveBeenCalledWith(approved)
    })

    it('aprovado: mostra as entregas, sem aviso', () => {
        renderLayout(partner({ status: 'APPROVED' }))
        expect(screen.getByText('lista de entregas')).toBeTruthy()
        expect(screen.queryByText('Completar cadastro')).toBeNull()
    })

    it('aprovado antes de o app pedir documentos: entrega e completa depois', () => {
        renderLayout(
            partner({ status: 'APPROVED', cpf: null, cnh: null, plate: null })
        )
        expect(screen.getByText('lista de entregas')).toBeTruthy()
        fireEvent.click(screen.getByText('Completar cadastro'))
        expect((screen.getByLabelText('CPF') as HTMLInputElement).value).toBe(
            ''
        )
        // completar não tira ninguém das entregas: sem o aviso de nova análise
        expect(screen.queryByText(/a loja confere de novo/)).toBeNull()
    })
})

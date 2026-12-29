import { MemoryRouter } from 'react-router-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminStore, User } from '../types'
import { createStore, getStore, listStores } from '../services/stores'
import { AuthContext, type AuthContextType } from './useAuth'
import { PanelStoreProvider } from './PanelStoreContext'
import { usePanelStore } from './usePanelStore'

vi.mock('../services/stores', () => ({
    createStore: vi.fn(),
    getStore: vi.fn(),
    listStores: vi.fn(),
}))

const store = (id: string, name: string): AdminStore => ({
    id,
    slug: id,
    name,
    category: 'lanchonetes',
    description: '',
    phone: '',
    logo: '',
    status: 'ACTIVE',
    statusReason: '',
    statusChangedAt: null,
    isOpen: true,
    location: null,
    deliveryFee: 4.99,
    freeDeliveryAbove: 60,
    minOrder: 0,
    createdAt: '',
    updatedAt: '',
    checklist: { activeProducts: 0, deliveryPartners: 0 },
})

const MAIN = store('s1', 'MucuriFood')
const SECOND = store('s2', 'Pão & Cia')

const user = (overrides: Partial<User>): User => ({
    id: 'u1',
    name: 'Ana',
    email: 'ana@teste.com',
    role: 'ADMIN',
    isActive: true,
    phone: '',
    avatar: '',
    lastLoginAt: null,
    createdAt: '',
    updatedAt: '',
    deliveryPartner: null,
    storeManager: null,
    ...overrides,
})

// mostra o que o painel decidiu e deixa trocar de loja
function Probe() {
    const { base, storeId, store: current, stores, selectStore } = usePanelStore()
    return (
        <div>
            <p>base {base}</p>
            <p>loja {storeId}</p>
            <p>nome {current?.name ?? '...'}</p>
            <p>lista {stores.length}</p>
            <button type="button" onClick={() => selectStore('s2')}>
                trocar
            </button>
        </div>
    )
}

const renderPanel = (current: User) => {
    const auth: AuthContextType = {
        user: current,
        status: 'authenticated',
        login: vi.fn(),
        register: vi.fn(),
        registerStore: vi.fn(),
        registerPartner: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
    }
    return render(
        <MemoryRouter>
            <AuthContext.Provider value={auth}>
                <PanelStoreProvider>
                    <Probe />
                </PanelStoreProvider>
            </AuthContext.Provider>
        </MemoryRouter>
    )
}

describe('loja do painel', () => {
    beforeEach(() => {
        localStorage.clear()
        vi.mocked(listStores).mockReset().mockResolvedValue([MAIN, SECOND])
        vi.mocked(getStore)
            .mockReset()
            .mockImplementation(async (id) => (id === 's2' ? SECOND : MAIN))
    })

    it('o lojista fica na loja dele, sem ver a lista de lojas', async () => {
        renderPanel(user({ role: 'LOJISTA', storeManager: { storeId: 's2' } }))

        expect(await screen.findByText('nome Pão & Cia')).toBeTruthy()
        expect(screen.getByText('base /painel')).toBeTruthy()
        expect(screen.getByText('lista 0')).toBeTruthy()
        expect(listStores).not.toHaveBeenCalled()
        expect(getStore).toHaveBeenCalledWith('s2', expect.anything())
    })

    it('lojista sem loja ligada à conta vê um aviso, não o painel', () => {
        renderPanel(user({ role: 'LOJISTA' }))

        expect(
            screen.getByText(/não está ligada a nenhuma loja/)
        ).toBeTruthy()
        expect(screen.queryByText(/^base/)).toBeNull()
    })

    it('o ADMIN começa na primeira loja (a principal) e pode trocar', async () => {
        renderPanel(user({ role: 'ADMIN' }))

        expect(await screen.findByText('nome MucuriFood')).toBeTruthy()
        expect(screen.getByText('base /admin')).toBeTruthy()
        expect(screen.getByText('lista 2')).toBeTruthy()

        fireEvent.click(screen.getByText('trocar'))
        expect(await screen.findByText('nome Pão & Cia')).toBeTruthy()
        // a escolha fica para a próxima visita
        expect(localStorage.getItem('mucurifood:panel-store')).toBe('s2')
    })

    it('o ADMIN volta para a loja escolhida antes; uma loja que sumiu cai na principal', async () => {
        localStorage.setItem('mucurifood:panel-store', 's2')
        const { unmount } = renderPanel(user({ role: 'ADMIN' }))
        expect(await screen.findByText('loja s2')).toBeTruthy()
        unmount()

        localStorage.setItem('mucurifood:panel-store', 'apagada')
        renderPanel(user({ role: 'ADMIN' }))
        expect(await screen.findByText('loja s1')).toBeTruthy()
    })

    it('sem lojas cadastradas, o ADMIN vê um aviso', async () => {
        vi.mocked(listStores).mockResolvedValue([])
        renderPanel(user({ role: 'ADMIN' }))

        await waitFor(() =>
            expect(
                screen.getByText('Nenhuma loja cadastrada ainda.')
            ).toBeTruthy()
        )
    })

    it('sem lojas cadastradas, o ADMIN cadastra a primeira e o painel abre', async () => {
        vi.mocked(listStores).mockResolvedValueOnce([])
        vi.mocked(createStore).mockResolvedValue(MAIN)
        renderPanel(user({ role: 'ADMIN' }))

        fireEvent.click(await screen.findByText('Cadastrar a primeira loja'))
        fireEvent.change(screen.getByLabelText('Nome da loja'), {
            target: { value: 'MucuriFood' },
        })
        fireEvent.change(screen.getByLabelText('Categoria'), {
            target: { value: 'lanchonetes' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'Cadastrar loja' }))

        expect(await screen.findByText('loja s1')).toBeTruthy()
        expect(createStore).toHaveBeenCalledTimes(1)
    })
})

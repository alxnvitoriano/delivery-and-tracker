import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PanelStore } from '../../types'
import {
    PanelStoreContext,
    type PanelStoreContextType,
} from '../../context/usePanelStore'
import { ApiError } from '../../services/api'
import { updateStore } from '../../services/stores'
import AdminStore from './AdminStore'

vi.mock('../../services/stores', () => ({
    updateStore: vi.fn(),
    saveStoreLocation: vi.fn(),
}))

// o formulário de endereço tem testes próprios; aqui só ocupa o lugar
vi.mock('../../components/Address/LocationFields', () => ({
    default: () => <p>campos de endereço</p>,
}))

const STORE: PanelStore = {
    id: 's2',
    slug: 'pao-cia',
    name: 'Pão & Cia',
    description: '',
    phone: '',
    logo: '',
    status: 'PENDING',
    statusReason: '',
    statusChangedAt: null,
    isOpen: false,
    location: null,
    deliveryFee: 4.99,
    freeDeliveryAbove: 60,
    minOrder: 0,
    createdAt: '',
    updatedAt: '',
}

let storeSaved: ReturnType<typeof vi.fn<PanelStoreContextType['storeSaved']>>

const renderPage = (store: PanelStore = STORE) => {
    storeSaved = vi.fn<PanelStoreContextType['storeSaved']>()
    const panel: PanelStoreContextType = {
        base: '/painel',
        isPlatformAdmin: false,
        storeId: store.id,
        store,
        storeError: undefined,
        reloadStore: vi.fn(),
        stores: [],
        selectStore: vi.fn(),
        storeSaved,
        reloadStores: vi.fn(),
    }
    return render(
        <PanelStoreContext.Provider value={panel}>
            <AdminStore />
        </PanelStoreContext.Provider>
    )
}

const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('Minha loja', () => {
    beforeEach(() => {
        vi.mocked(updateStore).mockReset()
    })

    it('avisa que a loja espera aprovação e mostra os valores atuais em reais', () => {
        renderPage()

        expect(screen.getByText(/espera a aprovação/)).toBeTruthy()
        expect(
            (screen.getByLabelText('Taxa de entrega (R$)') as HTMLInputElement)
                .value
        ).toBe('4,99')
        expect(
            (screen.getByLabelText('Grátis acima de (R$)') as HTMLInputElement)
                .value
        ).toBe('60,00')
        expect(screen.getByText('Fechada agora')).toBeTruthy()
    })

    it('mostra ao lojista o motivo da recusa e da suspensão', () => {
        const { unmount } = renderPage({
            ...STORE,
            status: 'REJECTED',
            statusReason: 'Não atendemos esse bairro ainda.',
        })
        expect(screen.getByText(/não foi aprovada/)).toBeTruthy()
        expect(
            screen.getByText('Não atendemos esse bairro ainda.')
        ).toBeTruthy()
        unmount()

        renderPage({ ...STORE, status: 'SUSPENDED', statusReason: 'Atrasos.' })
        expect(screen.getByText(/pedidos em andamento continuam/)).toBeTruthy()
        expect(screen.getByText('Atrasos.')).toBeTruthy()
    })

    it('salva os valores em reais; "grátis acima de" vazio vira null', async () => {
        vi.mocked(updateStore).mockResolvedValue({ ...STORE, deliveryFee: 3.5 })
        renderPage()

        type('Taxa de entrega (R$)', '3,50')
        type('Grátis acima de (R$)', '')
        type('Pedido mínimo (R$)', '1.000,00')
        fireEvent.click(screen.getByText('Salvar dados da loja'))

        await waitFor(() => expect(storeSaved).toHaveBeenCalled())
        expect(updateStore).toHaveBeenCalledWith('s2', {
            name: 'Pão & Cia',
            phone: '',
            description: '',
            logo: '',
            deliveryFee: 3.5,
            freeDeliveryAbove: null,
            minOrder: 1000,
        })
    })

    it('salva o logo da loja e recusa um link que não é http(s)', async () => {
        vi.mocked(updateStore).mockResolvedValue(STORE)
        renderPage()

        type('Logo (link da imagem)', 'javascript:alert(1)')
        fireEvent.click(screen.getByText('Salvar dados da loja'))
        expect(
            screen.getByText('Informe um link http(s) de imagem.')
        ).toBeTruthy()
        expect(updateStore).not.toHaveBeenCalled()

        type('Logo (link da imagem)', ' https://cdn.exemplo.com/logo.png ')
        expect(screen.getByAltText('Prévia do logo').getAttribute('src')).toBe(
            'https://cdn.exemplo.com/logo.png'
        )
        fireEvent.click(screen.getByText('Salvar dados da loja'))
        await waitFor(() => expect(storeSaved).toHaveBeenCalled())
        expect(updateStore).toHaveBeenCalledWith(
            's2',
            expect.objectContaining({
                logo: 'https://cdn.exemplo.com/logo.png',
            })
        )
    })

    it('não envia um valor que não é dinheiro', () => {
        renderPage()

        type('Taxa de entrega (R$)', 'quatro')
        fireEvent.click(screen.getByText('Salvar dados da loja'))

        expect(
            screen.getByText('Use um valor em reais, como 4,99.')
        ).toBeTruthy()
        expect(updateStore).not.toHaveBeenCalled()
    })

    it('mostra no campo o erro que a API devolve', async () => {
        vi.mocked(updateStore).mockRejectedValue(
            new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', {
                deliveryFee: 'Deve ser de R$ 0,00 a R$ 100,00.',
            })
        )
        renderPage()

        type('Taxa de entrega (R$)', '500')
        fireEvent.click(screen.getByText('Salvar dados da loja'))

        expect(
            await screen.findByText('Deve ser de R$ 0,00 a R$ 100,00.')
        ).toBeTruthy()
    })

    it('abre a loja com um clique', async () => {
        vi.mocked(updateStore).mockResolvedValue({ ...STORE, isOpen: true })
        renderPage()

        fireEvent.click(screen.getByText('Abrir a loja'))

        await waitFor(() =>
            expect(storeSaved).toHaveBeenCalledWith({ ...STORE, isOpen: true })
        )
        expect(updateStore).toHaveBeenCalledWith('s2', { isOpen: true })
    })
})

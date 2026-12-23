import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminStore, PanelStore } from '../../types'
import { changeStoreStatus } from '../../services/stores'
import StoreReviewCard from './StoreReviewCard'

// Cartão da loja na lista do ADMIN (components/Admin/StoreReviewCard.tsx):
// checklist da aprovação e as decisões possíveis em cada situação.

vi.mock('../../services/stores', () => ({ changeStoreStatus: vi.fn() }))

const LOCATION = {
    address: 'Rua Severino Vieira, 45, Centro',
    city: 'Mucuri',
    state: 'BA',
    zip: '45930000',
    lat: -18.0878,
    lng: -39.5514,
}

const STORE: AdminStore = {
    id: 's2',
    slug: 'pastelaria-da-rua',
    name: 'Pastelaria da Rua',
    category: 'restaurantes',
    description: '',
    phone: '(73) 3333-4444',
    logo: '',
    status: 'PENDING',
    statusReason: '',
    statusChangedAt: null,
    isOpen: false,
    location: LOCATION,
    deliveryFee: 4.99,
    freeDeliveryAbove: null,
    minOrder: 0,
    createdAt: '2026-12-19T12:00:00.000Z',
    updatedAt: '2026-12-19T12:00:00.000Z',
    checklist: { activeProducts: 3, deliveryPartners: 0 },
}

let onChanged: ReturnType<typeof vi.fn<(store: PanelStore) => void>>

const renderCard = (store: AdminStore = STORE) => {
    onChanged = vi.fn<(store: PanelStore) => void>()
    return render(
        <ul>
            <StoreReviewCard
                store={store}
                isCurrent={false}
                onChanged={onChanged}
                onManagers={vi.fn()}
                onOpenPanel={vi.fn()}
            />
        </ul>
    )
}

describe('cartão da loja na aprovação', () => {
    beforeEach(() => {
        vi.mocked(changeStoreStatus).mockReset()
    })

    it('mostra o checklist da aprovação', () => {
        renderCard()
        expect(screen.getByText('Endereço no mapa')).toBeTruthy()
        expect(screen.getByText('(73) 3333-4444')).toBeTruthy()
        expect(screen.getByText('3 produtos à venda')).toBeTruthy()
        expect(screen.getByText('0 entregadores ativos')).toBeTruthy()
    })

    it('sem o endereço no mapa, não deixa aprovar', () => {
        renderCard({ ...STORE, location: null })
        expect(
            screen.getByText('Sem endereço no mapa (obrigatório para aprovar)')
        ).toBeTruthy()
        expect(
            (screen.getByText('Aprovar').closest('button') as HTMLButtonElement)
                .disabled
        ).toBe(true)
    })

    it('aprova a inscrição', async () => {
        vi.mocked(changeStoreStatus).mockResolvedValue({
            ...STORE,
            status: 'ACTIVE',
        })
        renderCard()
        fireEvent.click(screen.getByText('Aprovar'))

        await waitFor(() => expect(onChanged).toHaveBeenCalled())
        expect(changeStoreStatus).toHaveBeenCalledWith('s2', { status: 'ACTIVE' })
    })

    it('recusa com o motivo digitado', async () => {
        vi.mocked(changeStoreStatus).mockResolvedValue({
            ...STORE,
            status: 'REJECTED',
        })
        renderCard()
        fireEvent.click(screen.getByText('Recusar'))
        fireEvent.change(screen.getByLabelText('Motivo'), {
            target: { value: '  Fora da área de entrega. ' },
        })
        fireEvent.click(screen.getByText('Recusar inscrição'))

        await waitFor(() => expect(onChanged).toHaveBeenCalled())
        expect(changeStoreStatus).toHaveBeenCalledWith('s2', {
            status: 'REJECTED',
            reason: 'Fora da área de entrega.',
        })
    })

    it('na vitrine só suspende; suspensa mostra o motivo e reativa', () => {
        const { unmount } = renderCard({ ...STORE, status: 'ACTIVE' })
        expect(screen.getByText('Suspender')).toBeTruthy()
        expect(screen.queryByText('Aprovar')).toBeNull()
        expect(screen.queryByText('Recusar')).toBeNull()
        unmount()

        renderCard({ ...STORE, status: 'SUSPENDED', statusReason: 'Atrasos.' })
        expect(screen.getByText('Atrasos.')).toBeTruthy()
        expect(screen.getByText('Reativar')).toBeTruthy()
        expect(screen.queryByText('Suspender')).toBeNull()
    })
})

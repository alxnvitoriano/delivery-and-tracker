import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeliveryProfile, Order, PanelStore, User } from '../../types'
import AssignPartnerModal from '../../components/Admin/AssignPartnerModal'
import {
    PanelStoreContext,
    type PanelStoreContextType,
} from '../../context/usePanelStore'
import {
    decideDeliveryPartner,
    listDeliveryPartners,
} from '../../services/users'
import AdminDeliveryPartners from './AdminDeliveryPartners'

// Entregadores no painel: convite, aprovação, recusa, e só os aprovados na
// escolha de quem leva o pedido.

vi.mock('../../services/users', () => ({
    decideDeliveryPartner: vi.fn(),
    listDeliveryPartners: vi.fn(),
    setUserActive: vi.fn(),
}))

const partner = (
    id: string,
    name: string,
    changes: Partial<DeliveryProfile> = {}
): User => ({
    id,
    name,
    email: `${id}@teste.com`,
    role: 'ENTREGADOR',
    isActive: true,
    phone: '(73) 98888-0000',
    avatar: '',
    lastLoginAt: null,
    createdAt: '',
    updatedAt: '',
    deliveryPartner: {
        id: `d-${id}`,
        storeId: 's1',
        vehicleType: 'bike',
        isAvailable: true,
        status: 'APPROVED',
        statusReason: '',
        statusChangedAt: null,
        cpf: '52998224725',
        cnh: '12345678900',
        plate: 'ABC1D23',
        ...changes,
    },
    storeManager: null,
})

const PENDING = partner('p1', 'João Moto', {
    status: 'PENDING',
    isAvailable: false,
})
// cadastrado pela plataforma, antes de o app pedir os documentos
const LEGACY = partner('p2', 'Bia Antiga', {
    cpf: null,
    cnh: null,
    plate: null,
})

const listed = (...items: User[]) =>
    vi
        .mocked(listDeliveryPartners)
        .mockResolvedValue({ items, total: items.length, page: 1, limit: 100 })

const renderPage = (status: PanelStore['status'] = 'ACTIVE') =>
    render(
        <PanelStoreContext.Provider
            value={
                {
                    storeId: 's1',
                    store: {
                        id: 's1',
                        name: 'Del Lanches',
                        slug: 'del-lanches',
                        status,
                    } as PanelStore,
                } as PanelStoreContextType
            }
        >
            <AdminDeliveryPartners />
        </PanelStoreContext.Provider>
    )

const click = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }))

describe('entregadores da loja', () => {
    beforeEach(() => {
        listed(LEGACY, PENDING)
    })

    it('mostra os documentos de quem espera e aprova', async () => {
        vi.mocked(decideDeliveryPartner).mockResolvedValue(
            partner('p1', 'João Moto')
        )
        renderPage()
        const waiting = await screen.findByRole('region', {
            name: 'Para conferir',
        })
        expect(within(waiting).getByText('529.982.247-25')).toBeTruthy()
        expect(within(waiting).getByText('12345678900')).toBeTruthy()
        expect(within(waiting).queryByText('Bia Antiga')).toBeNull()

        click('Aprovar')
        await waitFor(() =>
            expect(screen.queryByText('Para conferir (1)')).toBeNull()
        )
        expect(decideDeliveryPartner).toHaveBeenCalledWith('p1', {
            status: 'APPROVED',
        })
        expect(screen.getByText('Aprovados (2)')).toBeTruthy()
    })

    it('recusa só com o motivo, que fica no cartão', async () => {
        vi.mocked(decideDeliveryPartner).mockResolvedValue(
            partner('p1', 'João Moto', {
                status: 'REJECTED',
                statusReason: 'CNH vencida',
            })
        )
        renderPage()
        await screen.findByText('João Moto')
        click('Recusar')
        fireEvent.change(screen.getByLabelText('Motivo'), {
            target: { value: ' CNH vencida ' },
        })
        click('Recusar cadastro')

        expect(await screen.findByText('Recusados (1)')).toBeTruthy()
        expect(screen.getByText('CNH vencida')).toBeTruthy()
        expect(decideDeliveryPartner).toHaveBeenCalledWith('p1', {
            status: 'REJECTED',
            reason: 'CNH vencida',
        })
    })

    it('o convite leva o link da loja, também para o WhatsApp', async () => {
        renderPage()
        await screen.findByText('João Moto')
        click('Convidar entregador')

        const url = `${window.location.origin}/cadastrar-entregador?loja=del-lanches`
        expect(
            (screen.getByLabelText('Link do convite') as HTMLInputElement).value
        ).toBe(url)
        const whatsapp = screen
            .getByRole('link', { name: 'Enviar no WhatsApp' })
            .getAttribute('href')
        expect(whatsapp).toContain('https://wa.me/?text=')
        expect(decodeURIComponent(whatsapp ?? '')).toContain(url)
    })

    it('loja suspensa não convida', async () => {
        renderPage('SUSPENDED')
        await screen.findByText('João Moto')
        expect(screen.queryByText('Convidar entregador')).toBeNull()
    })
})

it('na escolha do entregador do pedido, só os aprovados', async () => {
    listed(PENDING, LEGACY)
    render(
        <AssignPartnerModal
            order={{ id: 'o1', store: { id: 's1' } } as Order}
            onAssigned={vi.fn()}
            onClose={vi.fn()}
        />
    )
    expect(await screen.findByText('Bia Antiga')).toBeTruthy()
    expect(screen.queryByText('João Moto')).toBeNull()
})

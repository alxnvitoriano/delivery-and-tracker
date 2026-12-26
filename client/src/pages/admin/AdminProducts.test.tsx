import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import toast from 'react-hot-toast'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PanelStore, Product } from '../../types'
import {
    PanelStoreContext,
    type PanelStoreContextType,
} from '../../context/usePanelStore'
import { ApiError } from '../../services/api'
import { listProducts, updateProduct } from '../../services/products'
import AdminProducts from './AdminProducts'

// Lista de produtos do painel: a loja liga e desliga cada produto.

vi.mock('../../services/products', () => ({
    listProducts: vi.fn(),
    updateProduct: vi.fn(),
}))

const PRODUCT: Product = {
    id: 'p1',
    storeId: 's1',
    store: { id: 's1', slug: 'del-lanches', name: 'Del Lanches', isOpen: true },
    name: 'X-Frango',
    description: '',
    price: 20,
    originalPrice: null,
    discount: 0,
    image: '/x-frango.webp',
    category: 'lanchonetes',
    unit: 'un',
    isAvailable: true,
    isOrganic: false,
    isActive: true,
    optionGroups: [],
    rating: 0,
    reviewCount: 0,
    createdAt: '',
    updatedAt: '',
}

const renderPage = () =>
    render(
        <MemoryRouter>
            <PanelStoreContext.Provider
                value={
                    {
                        base: '/painel',
                        isPlatformAdmin: false,
                        storeId: 's1',
                        store: { id: 's1', name: 'Del Lanches' } as PanelStore,
                    } as PanelStoreContextType
                }
            >
                <AdminProducts />
            </PanelStoreContext.Provider>
        </MemoryRouter>
    )

// o cartão (celular) e a tabela (telas largas) ficam os dois no DOM do teste
const switches = () =>
    screen.findAllByRole('switch', { name: 'X-Frango disponível' })

const checked = async () =>
    (await switches()).map((item) => item.getAttribute('aria-checked'))

describe('disponibilidade do produto', () => {
    beforeEach(() => {
        vi.mocked(listProducts).mockResolvedValue({
            items: [PRODUCT],
            total: 1,
            page: 1,
            limit: 50,
        })
        vi.mocked(updateProduct).mockImplementation(async (_id, changes) => ({
            ...PRODUCT,
            ...changes,
        }))
    })

    it('desliga o produto em falta e liga de novo, sem confirmação', async () => {
        const confirm = vi.spyOn(window, 'confirm')
        renderPage()
        expect(await checked()).toEqual(['true', 'true'])

        fireEvent.click((await switches())[0])
        await waitFor(async () =>
            expect(await checked()).toEqual(['false', 'false'])
        )
        expect(updateProduct).toHaveBeenLastCalledWith('p1', {
            isAvailable: false,
        })
        expect(screen.getAllByText('Indisponível')).toHaveLength(2)
        // indisponível não é oculto: o status não muda
        expect(screen.getAllByText('Na loja')).toHaveLength(2)

        fireEvent.click((await switches())[0])
        await waitFor(async () =>
            expect(await checked()).toEqual(['true', 'true'])
        )
        expect(updateProduct).toHaveBeenLastCalledWith('p1', {
            isAvailable: true,
        })
        expect(confirm).not.toHaveBeenCalled()
    })

    it('se a API falhar, a chave fica como estava e o motivo aparece', async () => {
        const error = vi.spyOn(toast, 'error')
        vi.mocked(updateProduct).mockRejectedValue(
            new ApiError(500, 'INTERNAL', 'Erro interno.')
        )
        renderPage()

        fireEvent.click((await switches())[0])
        await waitFor(() => expect(error).toHaveBeenCalledWith('Erro interno.'))
        expect(await checked()).toEqual(['true', 'true'])
    })
})

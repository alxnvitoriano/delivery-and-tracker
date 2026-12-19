import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Product, ShowcaseStore } from '../types'
import { CartContext, type CartContextType } from '../context/useCart'
import { ApiError } from '../services/api'
import { listProducts } from '../services/products'
import { getShowcaseStore } from '../services/stores'
import StorePage from './StorePage'

vi.mock('../services/stores', () => ({ getShowcaseStore: vi.fn() }))
vi.mock('../services/products', () => ({
    MAX_PAGE_LIMIT: 100,
    listProducts: vi.fn(),
}))

const STORE: ShowcaseStore = {
    id: 's1',
    slug: 'burguer-do-ze',
    name: 'Burguer do Zé',
    description: 'Lanches na chapa desde 1998',
    phone: '(73) 99999-0000',
    logo: '',
    isOpen: true,
    deliveryFee: 3.5,
    freeDeliveryAbove: 50,
    minOrder: 20,
    address: {
        address: 'Rua Severino Vieira, 45',
        city: 'Mucuri',
        state: 'BA',
    },
}

const product = (id: string, name: string, category: string): Product => ({
    id,
    storeId: STORE.id,
    store: { id: STORE.id, slug: STORE.slug, name: STORE.name, isOpen: true },
    name,
    description: '',
    price: 20,
    originalPrice: null,
    discount: 0,
    image: '',
    category,
    unit: 'un',
    stock: 5,
    isOrganic: false,
    isActive: true,
    rating: 0,
    reviewCount: 0,
    createdAt: '',
    updatedAt: '',
})

const MENU = [
    product('p1', 'Pão de Queijo', 'lanches'),
    product('p2', 'Suco de Laranja', 'bebidas'),
    product('p3', 'Água com Gás', 'bebidas'),
]

beforeEach(() => {
    vi.mocked(getShowcaseStore).mockReset()
    vi.mocked(listProducts).mockReset()
    vi.mocked(getShowcaseStore).mockResolvedValue(STORE)
    vi.mocked(listProducts).mockResolvedValue({
        items: MENU,
        total: MENU.length,
        page: 1,
        limit: 100,
    })
})

const renderPage = (slug = 'burguer-do-ze') =>
    render(
        <MemoryRouter initialEntries={[`/lojas/${slug}`]}>
            <CartContext.Provider
                value={{ addToCart: vi.fn() } as unknown as CartContextType}
            >
                <Routes>
                    <Route
                        path="/lojas/:slug"
                        element={<StorePage />}
                    />
                </Routes>
            </CartContext.Provider>
        </MemoryRouter>
    )

const sectionTitles = () =>
    screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

describe('StorePage', () => {
    it('mostra os dados da loja e o cardápio por categoria', async () => {
        renderPage()
        expect(
            await screen.findByRole('heading', { name: 'Burguer do Zé' })
        ).toBeTruthy()
        expect(screen.getByText('Lanches na chapa desde 1998')).toBeTruthy()
        expect(
            screen.getByText('Entrega R$ 3,50 · grátis acima de R$ 50,00')
        ).toBeTruthy()
        expect(screen.getByText('Pedido mínimo R$ 20,00')).toBeTruthy()

        await screen.findByText('Suco de Laranja')
        // a ordem das categorias é a da Home: Bebidas vem antes de Lanches
        expect(sectionTitles()).toEqual(['Bebidas', 'Lanches'])
        expect(listProducts).toHaveBeenCalledWith(
            expect.objectContaining({ storeId: 's1', sort: 'name' }),
            expect.anything()
        )
    })

    it('a busca filtra o cardápio sem diferenciar acentos', async () => {
        renderPage()
        await screen.findByText('Suco de Laranja')
        fireEvent.change(screen.getByLabelText('Buscar em Burguer do Zé'), {
            target: { value: 'agua' },
        })
        expect(screen.getByText('Água com Gás')).toBeTruthy()
        expect(screen.queryByText('Suco de Laranja')).toBeNull()
        expect(screen.queryByText('Pão de Queijo')).toBeNull()

        fireEvent.change(screen.getByLabelText('Buscar em Burguer do Zé'), {
            target: { value: 'pizza' },
        })
        expect(screen.getByText('Nada encontrado para “pizza”.')).toBeTruthy()
    })

    it('loja fechada avisa que os pedidos voltam quando abrir', async () => {
        vi.mocked(getShowcaseStore).mockResolvedValue({
            ...STORE,
            isOpen: false,
        })
        renderPage()
        expect((await screen.findByRole('status')).textContent).toContain(
            'Burguer do Zé está fechada agora'
        )
    })

    it('loja fora da vitrine mostra que não foi encontrada', async () => {
        vi.mocked(getShowcaseStore).mockRejectedValue(
            new ApiError(404, 'NOT_FOUND', 'Loja não encontrada.')
        )
        renderPage('pastel-pendente')
        expect(await screen.findByText('Loja não encontrada')).toBeTruthy()
        expect(
            screen
                .getByRole('link', { name: 'Ver as lojas' })
                .getAttribute('href')
        ).toBe('/lojas')
        expect(listProducts).not.toHaveBeenCalled()
    })
})

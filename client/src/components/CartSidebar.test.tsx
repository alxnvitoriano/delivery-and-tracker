import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CartItem, Product, ShowcaseStore, User } from '../types'
import { AuthContext, type AuthContextType } from '../context/useAuth'
import { CartContext, type CartContextType } from '../context/useCart'
import { ApiError } from '../services/api'
import { getShowcaseStore } from '../services/stores'
import { itemPrice } from '../utils/productOptions'
import CartSidebar from './CartSidebar'

// a loja do carrinho vem da vitrine: taxa, entrega grátis, mínimo, aberta
vi.mock('../services/stores', () => ({ getShowcaseStore: vi.fn() }))

const STORE_SUMMARY = {
    id: 's1',
    slug: 'burguer-do-ze',
    name: 'Burguer do Zé',
    isOpen: true,
}

const showcaseStore = (
    overrides: Partial<ShowcaseStore> = {}
): ShowcaseStore => ({
    ...STORE_SUMMARY,
    description: '',
    phone: '',
    logo: '',
    deliveryFee: 4.99,
    freeDeliveryAbove: 60,
    minOrder: 0,
    address: null,
    ...overrides,
})

beforeEach(() => {
    vi.mocked(getShowcaseStore).mockReset()
    vi.mocked(getShowcaseStore).mockResolvedValue(showcaseStore())
})

const product = (overrides: Partial<Product>): Product => ({
    id: 'p1',
    storeId: STORE_SUMMARY.id,
    store: STORE_SUMMARY,
    name: 'Maçã',
    description: '',
    price: 12.5,
    originalPrice: null,
    discount: 0,
    image: '',
    category: 'lanchonetes',
    unit: 'kg',
    isAvailable: true,
    isActive: true,
    optionGroups: [],
    rating: 4.5,
    reviewCount: 3,
    createdAt: '',
    updatedAt: '',
    ...overrides,
})

// sem adicionais, a menos que o teste diga
type TestItem = Omit<CartItem, 'options'> & Partial<Pick<CartItem, 'options'>>

const renderCart = (
    testItems: TestItem[],
    {
        isCartOpen = true,
        user = null,
    }: { isCartOpen?: boolean; user?: User | null } = {}
) => {
    const items = testItems.map((item) => ({ options: [], ...item }))
    const cart: CartContextType = {
        items,
        cartStore: items[0]?.product.store ?? null,
        addToCart: vi.fn(),
        pendingStoreSwitch: null,
        confirmStoreSwitch: vi.fn(),
        cancelStoreSwitch: vi.fn(),
        removeFromCart: vi.fn(),
        updateQuantity: vi.fn(),
        clearCart: vi.fn(),
        syncWithQuote: vi.fn(),
        cartCount: items.reduce((sum, item) => sum + item.quantity, 0),
        cartTotal: items.reduce(
            (sum, item) => sum + itemPrice(item) * item.quantity,
            0
        ),
        isCartOpen,
        setIsCartOpen: vi.fn(),
    }
    const auth: AuthContextType = {
        user,
        status: user ? 'authenticated' : 'anonymous',
        login: vi.fn(),
        register: vi.fn(),
        registerStore: vi.fn(),
        registerPartner: vi.fn(),
        logout: vi.fn(),
        updateUser: vi.fn(),
    }
    const view = render(
        <MemoryRouter>
            <AuthContext.Provider value={auth}>
                <CartContext.Provider value={cart}>
                    <CartSidebar />
                </CartContext.Provider>
            </AuthContext.Provider>
        </MemoryRouter>
    )
    return { ...view, cart }
}

// texto da linha (rótulo + valor) de um resumo do carrinho
const row = (label: string) =>
    screen.getByText(label).parentElement?.textContent

describe('CartSidebar', () => {
    it('fechado, não mostra nada', () => {
        const { container } = renderCart([], { isCartOpen: false })
        expect(container.innerHTML).toBe('')
    })

    it('mostra preços, subtotal, entrega e total no formato brasileiro', async () => {
        renderCart([
            { product: product({}), quantity: 2 },
            {
                product: product({
                    id: 'p2',
                    name: 'Leite',
                    price: 4.99,
                    unit: 'L',
                }),
                quantity: 1,
            },
        ])
        expect(screen.getByText('2 itens')).toBeTruthy()
        expect(screen.getByText('R$ 12,50 / kg')).toBeTruthy()
        expect(screen.getByText('R$ 25,00')).toBeTruthy()
        expect(row('Subtotal')).toBe('SubtotalR$ 29,99')
        await screen.findByText(
            'Entrega grátis para pedidos acima de R$ 60,00!'
        )
        expect(row('Entrega')).toBe('EntregaR$ 4,99')
        expect(row('Taxa de serviço')).toBe('Taxa de serviçoR$ 0,99')
        expect(row('Total')).toBe('TotalR$ 35,97')
        expect(screen.getByRole('link', { name: 'Burguer do Zé' })).toBeTruthy()
        expect(getShowcaseStore).toHaveBeenCalledWith(
            'burguer-do-ze',
            expect.anything()
        )
    })

    it('com adicionais: mostra as escolhas, o preço com elas e mexe só naquele item', async () => {
        const acai = product({ name: 'Açaí', price: 15, unit: 'un' })
        const { cart } = renderCart([
            {
                product: acai,
                quantity: 2,
                options: [
                    { id: 'g', groupName: 'Tamanho', name: '500 ml', price: 5 },
                    { id: 'b', groupName: 'Extras', name: 'Banana', price: 0 },
                    { id: 'a', groupName: 'Extras', name: 'Aveia', price: 2 },
                ],
            },
            { product: acai, quantity: 1 },
        ])
        expect(screen.getByText('Tamanho: 500 ml (+ R$ 5,00)')).toBeTruthy()
        expect(
            screen.getByText('Extras: Banana, Aveia (+ R$ 2,00)')
        ).toBeTruthy()
        expect(screen.getByText('R$ 22,00 / un')).toBeTruthy()
        expect(row('Subtotal')).toBe('SubtotalR$ 59,00')

        const [first, second] = screen.getAllByRole('button', {
            name: 'Remover Açaí do carrinho',
        })
        fireEvent.click(first)
        expect(cart.removeFromCart).toHaveBeenLastCalledWith('p1:a,b,g')
        fireEvent.click(second)
        expect(cart.removeFromCart).toHaveBeenLastCalledWith('p1')
        await screen.findByText(/Entrega grátis para pedidos/)
    })

    it('acima do valor da loja, a entrega é grátis', async () => {
        renderCart([{ product: product({ price: 31 }), quantity: 2 }])
        expect(screen.getByText('1 item')).toBeTruthy()
        await screen.findByText('Grátis')
        expect(row('Entrega')).toBe('EntregaGrátis')
        expect(row('Total')).toBe('TotalR$ 62,99')
        expect(screen.queryByText(/Entrega grátis para pedidos/)).toBeNull()
    })

    it('os botões de quantidade e de remover dizem de qual produto são', () => {
        const { cart } = renderCart([{ product: product({}), quantity: 2 }])

        fireEvent.click(
            screen.getByRole('button', { name: 'Pôr mais uma unidade de Maçã' })
        )
        expect(cart.updateQuantity).toHaveBeenCalledWith('p1', 3)

        fireEvent.click(
            screen.getByRole('button', { name: 'Tirar uma unidade de Maçã' })
        )
        expect(cart.updateQuantity).toHaveBeenLastCalledWith('p1', 1)

        fireEvent.click(
            screen.getByRole('button', { name: 'Remover Maçã do carrinho' })
        )
        expect(cart.removeFromCart).toHaveBeenCalledWith('p1')

        fireEvent.click(screen.getByRole('button', { name: 'Fechar carrinho' }))
        expect(cart.setIsCartOpen).toHaveBeenCalledWith(false)
    })

    it('só cliente vai para o pagamento', () => {
        const admin = { id: 'u1', name: 'Loja', role: 'ADMIN' } as User
        renderCart([{ product: product({}), quantity: 1 }], { user: admin })

        const checkout = screen.getByRole('button', {
            name: 'Ir para o pagamento',
        }) as HTMLButtonElement
        expect(checkout.disabled).toBe(true)
        expect(
            screen.getByText('Pedidos são feitos com uma conta de cliente.')
        ).toBeTruthy()
    })
})

describe('CartSidebar: regras da loja', () => {
    const checkoutButton = () =>
        screen.getByRole('button', {
            name: 'Ir para o pagamento',
        }) as HTMLButtonElement

    it('usa a taxa da loja e não promete entrega grátis quando a loja não dá', async () => {
        vi.mocked(getShowcaseStore).mockResolvedValue(
            showcaseStore({ deliveryFee: 3.5, freeDeliveryAbove: null })
        )
        renderCart([{ product: product({ price: 100 }), quantity: 1 }])
        await screen.findByText('R$ 3,50')
        expect(row('Total')).toBe('TotalR$ 104,49')
        expect(screen.queryByText(/Entrega grátis para pedidos/)).toBeNull()
        expect(checkoutButton().disabled).toBe(false)
    })

    it('abaixo do pedido mínimo, diz quanto falta e não deixa seguir', async () => {
        vi.mocked(getShowcaseStore).mockResolvedValue(
            showcaseStore({ minOrder: 30 })
        )
        renderCart([{ product: product({}), quantity: 2 }])
        expect((await screen.findByRole('alert')).textContent).toBe(
            'Faltam R$ 5,00 para o pedido mínimo de R$ 30,00.'
        )
        expect(checkoutButton().disabled).toBe(true)
    })

    it('loja fechada não deixa seguir', async () => {
        vi.mocked(getShowcaseStore).mockResolvedValue(
            showcaseStore({ isOpen: false })
        )
        renderCart([{ product: product({}), quantity: 1 }])
        expect((await screen.findByRole('alert')).textContent).toBe(
            'Burguer do Zé está fechada agora. Volte mais tarde.'
        )
        expect(checkoutButton().disabled).toBe(true)
    })

    it('loja que saiu da vitrine não deixa seguir', async () => {
        vi.mocked(getShowcaseStore).mockRejectedValue(
            new ApiError(404, 'NOT_FOUND', 'Loja não encontrada.')
        )
        renderCart([{ product: product({}), quantity: 1 }])
        expect((await screen.findByRole('alert')).textContent).toBe(
            'Esta loja saiu da vitrine. Esvazie o carrinho para pedir em outra.'
        )
        expect(checkoutButton().disabled).toBe(true)
    })
})

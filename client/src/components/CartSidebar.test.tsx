import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { CartItem, Product, User } from '../types'
import { AuthContext, type AuthContextType } from '../context/useAuth'
import { CartContext, type CartContextType } from '../context/useCart'
import CartSidebar from './CartSidebar'

const product = (overrides: Partial<Product>): Product => ({
    id: 'p1',
    name: 'Maçã',
    description: '',
    price: 12.5,
    originalPrice: null,
    discount: 0,
    image: '',
    category: 'fruits_vegetables',
    unit: 'kg',
    stock: 10,
    isOrganic: false,
    isActive: true,
    rating: 4.5,
    reviewCount: 3,
    createdAt: '',
    updatedAt: '',
    ...overrides,
})

const renderCart = (
    items: CartItem[],
    {
        isCartOpen = true,
        user = null,
    }: { isCartOpen?: boolean; user?: User | null } = {}
) => {
    const cart: CartContextType = {
        items,
        addToCart: vi.fn(),
        removeFromCart: vi.fn(),
        updateQuantity: vi.fn(),
        clearCart: vi.fn(),
        syncWithQuote: vi.fn(),
        cartCount: items.reduce((sum, item) => sum + item.quantity, 0),
        cartTotal: items.reduce(
            (sum, item) => sum + item.product.price * item.quantity,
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

    it('mostra preços, subtotal, entrega e total no formato brasileiro', () => {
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
        expect(row('Entrega')).toBe('EntregaR$ 4,99')
        expect(row('Total')).toBe('TotalR$ 34,98')
        expect(
            screen.getByText('Entrega grátis para pedidos acima de R$ 60,00!')
        ).toBeTruthy()
    })

    it('acima de R$ 60, a entrega é grátis', () => {
        renderCart([{ product: product({ price: 31 }), quantity: 2 }])
        expect(screen.getByText('1 item')).toBeTruthy()
        expect(row('Entrega')).toBe('EntregaGrátis')
        expect(row('Total')).toBe('TotalR$ 62,00')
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

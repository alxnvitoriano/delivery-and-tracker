import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import toast from 'react-hot-toast'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Address, Product, Quote, ShowcaseStore } from '../types'
import { AuthContext, type AuthContextType } from '../context/useAuth'
import { CartContext, type CartContextType } from '../context/useCart'
import { listAddresses } from '../services/addresses'
import { ApiError } from '../services/api'
import {
    createOrder,
    quoteOrder,
    type CardPaymentInput,
} from '../services/orders'
import { getPaymentConfig } from '../services/payments'
import { getShowcaseStore } from '../services/stores'
import Checkout from './Checkout'

vi.mock('../services/addresses', () => ({
    MAX_ADDRESSES: 10,
    listAddresses: vi.fn(),
}))
vi.mock('../services/payments', () => ({ getPaymentConfig: vi.fn() }))
vi.mock('../services/stores', () => ({ getShowcaseStore: vi.fn() }))
vi.mock('../services/orders', () => ({
    createOrder: vi.fn(),
    quoteOrder: vi.fn(),
}))
// no lugar do formulário do Mercado Pago, que roda num iframe dele
vi.mock('../components/Checkout/CardPaymentForm', () => ({
    default: ({
        onSubmit,
    }: {
        onSubmit: (card: CardPaymentInput) => Promise<void>
    }) => <button onClick={() => void onSubmit(CARD)}>Pagar com cartão</button>,
}))

const CARD = { token: 'token', paymentMethodId: 'visa' } as CardPaymentInput

const STORE = { id: 's1', slug: 'loja', name: 'Loja', isOpen: true }

const ADDRESS: Address = {
    id: 'a1',
    label: 'Casa',
    address: 'Rua das Flores, 120',
    city: 'Mucuri',
    state: 'BA',
    zip: '45930000',
    isDefault: true,
    lat: -18.0878,
    lng: -39.5525,
    createdAt: '',
    updatedAt: '',
}

const PRODUCT = {
    id: 'p1',
    name: 'Pão de Queijo',
    price: 20,
    image: 'https://exemplo.com/pao.jpg',
    unit: 'un',
    store: STORE,
    optionGroups: [],
} as unknown as Product

const QUOTE: Quote = {
    items: [],
    subtotal: 20,
    deliveryFee: 5,
    platformFee: 0.99,
    total: 25.99,
    freeDeliveryAbove: null,
    store: STORE,
}

const renderPage = () =>
    render(
        <MemoryRouter>
            <AuthContext.Provider
                value={
                    {
                        user: { email: 'ana@exemplo.com' },
                    } as unknown as AuthContextType
                }
            >
                <CartContext.Provider
                    value={
                        {
                            items: [
                                { product: PRODUCT, options: [], quantity: 1 },
                            ],
                            cartStore: STORE,
                            cartTotal: 20,
                            cartCount: 1,
                            clearCart: vi.fn(),
                            syncWithQuote: vi.fn(),
                        } as unknown as CartContextType
                    }
                >
                    <Checkout />
                </CartContext.Provider>
            </AuthContext.Provider>
        </MemoryRouter>
    )

const payWithCard = async () => {
    fireEvent.click(await screen.findByText('Continuar para pagamento'))
    fireEvent.click(
        await screen.findByRole('radio', { name: /Cartão de crédito online/ })
    )
    fireEvent.click(screen.getByText('Revisar pedido'))
    fireEvent.click(await screen.findByText('Pagar com cartão'))
}

beforeEach(() => {
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
    vi.mocked(listAddresses).mockResolvedValue([ADDRESS])
    vi.mocked(quoteOrder).mockResolvedValue(QUOTE)
    vi.mocked(getShowcaseStore).mockResolvedValue({
        ...STORE,
        deliveryFee: 5,
        freeDeliveryAbove: null,
    } as ShowcaseStore)
    vi.mocked(getPaymentConfig).mockResolvedValue({
        enabled: true,
        publicKey: 'TEST-chave',
        pixExpirationMinutes: 30,
        cardMaxInstallments: 1,
    })
})

describe('Checkout com cartão', () => {
    it.each([
        ['PAYMENT_REJECTED', 402, 'Saldo ou limite insuficiente.'],
        ['CARD_ATTEMPTS_EXCEEDED', 429, 'Pague com Pix ou na entrega.'],
    ])(
        '%s: o motivo fica na tela, junto do formulário',
        async (code, status, message) => {
            const toasted = vi.spyOn(toast, 'error')
            vi.mocked(createOrder).mockRejectedValue(
                new ApiError(status, code, message)
            )
            renderPage()
            await payWithCard()

            expect((await screen.findByRole('alert')).textContent).toBe(message)
            expect(screen.getByText('Pagar com cartão')).toBeTruthy()
            expect(toasted).not.toHaveBeenCalled()
        }
    )
})

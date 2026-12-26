import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ChosenOption, Product, ProductStore, Quote } from '../types'
import { CartProvider } from './CartContext'
import { useCart } from './useCart'

// O carrinho é de uma loja só: produto de outra loja pergunta antes de esvaziar

const BURGUER: ProductStore = {
    id: 's1',
    slug: 'burguer-do-ze',
    name: 'Burguer do Zé',
    isOpen: true,
}
const ACAI: ProductStore = {
    id: 's2',
    slug: 'acai-da-praia',
    name: 'Açaí da Praia',
    isOpen: true,
}

const product = (id: string, store: ProductStore): Product => ({
    id,
    storeId: store.id,
    store,
    name: `Produto ${id}`,
    description: '',
    price: 10,
    originalPrice: null,
    discount: 0,
    image: '',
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
})

const wrapper = ({ children }: { children: ReactNode }) => (
    <CartProvider>{children}</CartProvider>
)

const GRANOLA: ChosenOption = {
    id: 'granola',
    groupName: 'Complementos',
    name: 'Granola',
    price: 2,
}
const BANANA: ChosenOption = { ...GRANOLA, id: 'banana', name: 'Banana' }

const ids = (items: { product: Product }[]) =>
    items.map((item) => item.product.id)

beforeEach(() => localStorage.clear())

describe('CartProvider: uma loja por carrinho', () => {
    it('itens da mesma loja entram direto', () => {
        const { result } = renderHook(() => useCart(), { wrapper })
        act(() => result.current.addToCart(product('x-burguer', BURGUER)))
        act(() => result.current.addToCart(product('x-salada', BURGUER), 2))

        expect(ids(result.current.items)).toEqual(['x-burguer', 'x-salada'])
        expect(result.current.cartStore?.id).toBe('s1')
        expect(result.current.pendingStoreSwitch).toBeNull()
    })

    it('não passa de 99 unidades por produto, o máximo da API', () => {
        const { result } = renderHook(() => useCart(), { wrapper })
        const burger = product('x-burguer', BURGUER)
        act(() => result.current.addToCart(burger, 98))
        act(() => result.current.addToCart(burger, 5))
        expect(result.current.items[0].quantity).toBe(99)

        act(() => result.current.updateQuantity('x-burguer', 100))
        expect(result.current.items[0].quantity).toBe(99)
    })

    it('produto de outra loja espera a escolha; manter não muda nada', () => {
        const { result } = renderHook(() => useCart(), { wrapper })
        act(() => result.current.addToCart(product('x-burguer', BURGUER)))
        act(() => result.current.addToCart(product('acai-500', ACAI)))

        expect(ids(result.current.items)).toEqual(['x-burguer'])
        expect(result.current.pendingStoreSwitch?.from.name).toBe(
            'Burguer do Zé'
        )
        expect(result.current.pendingStoreSwitch?.product.id).toBe('acai-500')

        act(() => result.current.cancelStoreSwitch())
        expect(result.current.pendingStoreSwitch).toBeNull()
        expect(ids(result.current.items)).toEqual(['x-burguer'])
    })

    it('esvaziar e adicionar deixa só o produto da loja nova', () => {
        const { result } = renderHook(() => useCart(), { wrapper })
        act(() => result.current.addToCart(product('x-burguer', BURGUER), 3))
        act(() => result.current.addToCart(product('acai-500', ACAI), 2))
        act(() => result.current.confirmStoreSwitch())

        expect(result.current.items).toEqual([
            { product: product('acai-500', ACAI), quantity: 2, options: [] },
        ])
        expect(result.current.cartStore?.slug).toBe('acai-da-praia')
        expect(result.current.pendingStoreSwitch).toBeNull()
    })

    it('carrinho salvo antes das lojas (sem a loja do produto) é descartado', () => {
        const old: Partial<Product> = { ...product('antigo', BURGUER) }
        delete old.store
        localStorage.setItem(
            'app_cart',
            JSON.stringify([
                { product: old, quantity: 1 },
                { product: product('novo', BURGUER), quantity: 1 },
            ])
        )
        const { result } = renderHook(() => useCart(), { wrapper })
        expect(ids(result.current.items)).toEqual(['novo'])
    })

    it('carrinho salvo com duas lojas fica só com a do primeiro item', () => {
        localStorage.setItem(
            'app_cart',
            JSON.stringify([
                { product: product('x-burguer', BURGUER), quantity: 1 },
                { product: product('acai-500', ACAI), quantity: 1 },
            ])
        )
        const { result } = renderHook(() => useCart(), { wrapper })
        expect(ids(result.current.items)).toEqual(['x-burguer'])
    })
})

describe('CartProvider: adicionais', () => {
    it('com adicionais diferentes é outro item; com os mesmos, soma', () => {
        const { result } = renderHook(() => useCart(), { wrapper })
        const acai = product('acai', ACAI)
        act(() => result.current.addToCart(acai, 1, [GRANOLA, BANANA]))
        act(() => result.current.addToCart(acai))
        // em outra ordem é a mesma escolha
        act(() => result.current.addToCart(acai, 2, [BANANA, GRANOLA]))

        expect(
            result.current.items.map((item) => [
                item.quantity,
                item.options.length,
            ])
        ).toEqual([
            [3, 2],
            [1, 0],
        ])
        // 3 x (10 + 2 + 2) + 10
        expect(result.current.cartTotal).toBe(52)

        act(() => result.current.updateQuantity('acai:banana,granola', 1))
        act(() => result.current.removeFromCart('acai'))
        expect(result.current.items).toHaveLength(1)
        expect(result.current.cartTotal).toBe(14)
    })

    it('trocar de loja leva os adicionais junto', () => {
        const { result } = renderHook(() => useCart(), { wrapper })
        act(() => result.current.addToCart(product('x-burguer', BURGUER)))
        act(() => result.current.addToCart(product('acai', ACAI), 1, [GRANOLA]))
        act(() => result.current.confirmStoreSwitch())
        expect(result.current.items[0].options).toEqual([GRANOLA])
    })

    it('carrinho salvo antes dos adicionais continua valendo', () => {
        const old: Partial<Product> = { ...product('x-burguer', BURGUER) }
        delete old.optionGroups
        localStorage.setItem(
            'app_cart',
            JSON.stringify([{ product: old, quantity: 2 }])
        )
        const { result } = renderHook(() => useCart(), { wrapper })
        expect(result.current.items[0].options).toEqual([])
        expect(result.current.items[0].product.optionGroups).toEqual([])
        expect(result.current.cartTotal).toBe(20)
    })

    it('a cotação atualiza os preços do produto e dos adicionais, item por item', () => {
        const { result } = renderHook(() => useCart(), { wrapper })
        const acai = product('acai', ACAI)
        act(() => result.current.addToCart(acai, 1, [GRANOLA]))
        act(() => result.current.addToCart(acai))

        const line = {
            productId: 'acai',
            name: 'Produto acai',
            image: '',
            unit: 'un',
            basePrice: 11,
            quantity: 1,
        }
        const quote = {
            items: [
                {
                    ...line,
                    options: [{ ...GRANOLA, price: 3 }],
                    price: 14,
                    total: 14,
                },
                { ...line, options: [], price: 11, total: 11 },
            ],
        } as unknown as Quote
        act(() => result.current.syncWithQuote(quote))
        expect(result.current.items[0].options[0].price).toBe(3)
        expect(result.current.items[1].options).toEqual([])
        expect(result.current.cartTotal).toBe(25)

        // sem mudança, o estado é o mesmo: não pede outra cotação à toa
        const before = result.current.items
        act(() => result.current.syncWithQuote(quote))
        expect(result.current.items).toBe(before)
    })
})

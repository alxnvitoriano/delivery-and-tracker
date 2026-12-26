import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Product, ProductStore } from '../types'
import { CartContext, type CartContextType } from '../context/useCart'
import ProductCard from './ProductCard'

const product = (
    store: ProductStore,
    changes: Partial<Product> = {}
): Product => ({
    id: 'p1',
    storeId: store.id,
    store,
    name: 'X-Burguer',
    description: '',
    price: 22,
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
    ...changes,
})

const renderCard = (store: ProductStore, changes?: Partial<Product>) => {
    const addToCart = vi.fn()
    const cart = { addToCart } as unknown as CartContextType
    render(
        <MemoryRouter>
            <CartContext.Provider value={cart}>
                <Routes>
                    <Route
                        path="/"
                        element={
                            <ProductCard product={product(store, changes)} />
                        }
                    />
                    <Route
                        path="/products/:id"
                        element={<p>página do produto</p>}
                    />
                </Routes>
            </CartContext.Provider>
        </MemoryRouter>
    )
    return addToCart
}

const STORE = { id: 's1', slug: 'burguer-do-ze', name: 'Burguer do Zé' }

describe('ProductCard', () => {
    it('mostra a loja, com link para a página dela', () => {
        renderCard({ ...STORE, isOpen: true })
        const link = screen.getByRole('link', { name: 'Burguer do Zé' })
        expect(link.getAttribute('href')).toBe('/lojas/burguer-do-ze')
    })

    it('em promoção: mostra o preço antigo riscado, o atual e a unidade', () => {
        renderCard({ ...STORE, isOpen: true }, { originalPrice: 30.5 })
        expect(screen.getByText('R$ 30,50').className).toContain('line-through')
        expect(screen.getByText('R$ 22,00').className).not.toContain(
            'line-through'
        )
        expect(screen.getByText('/un')).toBeTruthy()
    })

    it('sem promoção: só o preço atual', () => {
        renderCard({ ...STORE, isOpen: true })
        expect(screen.getAllByText(/R\$/)).toHaveLength(1)
    })

    it('loja aberta: o botão põe no carrinho', () => {
        const addToCart = renderCard({ ...STORE, isOpen: true })
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Adicionar X-Burguer ao carrinho',
            })
        )
        expect(addToCart).toHaveBeenCalledTimes(1)
    })

    it('com adicionais: o preço é o menor possível e o botão abre o produto', () => {
        const addToCart = renderCard(
            { ...STORE, isOpen: true },
            {
                originalPrice: 30,
                optionGroups: [
                    {
                        id: 'g1',
                        name: 'Tamanho',
                        minChoices: 1,
                        maxChoices: 1,
                        options: [
                            {
                                id: 'o1',
                                name: 'Grande',
                                price: 8,
                                isAvailable: true,
                            },
                            {
                                id: 'o2',
                                name: 'Médio',
                                price: 3,
                                isAvailable: true,
                            },
                        ],
                    },
                ],
            }
        )
        expect(screen.getByText('a partir de')).toBeTruthy()
        expect(screen.getByText('R$ 25,00')).toBeTruthy()
        expect(screen.getByText('R$ 33,00').className).toContain('line-through')

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Escolher os adicionais de X-Burguer',
            })
        )
        expect(addToCart).not.toHaveBeenCalled()
        expect(screen.getByText('página do produto')).toBeTruthy()
    })

    it('loja fechada: o produto aparece, mas o botão fica desligado', () => {
        const addToCart = renderCard({ ...STORE, isOpen: false })
        const button = screen.getByRole('button', {
            name: 'Burguer do Zé está fechada agora',
        }) as HTMLButtonElement
        expect(button.disabled).toBe(true)
        expect(screen.getByText('Burguer do Zé · fechada')).toBeTruthy()
        fireEvent.click(button)
        expect(addToCart).not.toHaveBeenCalled()
    })
})

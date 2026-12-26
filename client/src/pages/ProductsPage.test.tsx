import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Product, ProductReviews, Review } from '../types'
import { AuthContext, type AuthContextType } from '../context/useAuth'
import { CartContext, type CartContextType } from '../context/useCart'
import { ApiError } from '../services/api'
import { getProduct, listProducts } from '../services/products'
import { listProductReviews } from '../services/reviews'
import ProductsPage from './ProductsPage'

// Avaliações na página do produto: a nota da loja ao lado do nome dela, o
// resumo do produto e os comentários com a resposta da loja.

vi.mock('../services/products', () => ({
    getProduct: vi.fn(),
    listProducts: vi.fn(),
}))
vi.mock('../services/reviews', () => ({ listProductReviews: vi.fn() }))

const PRODUCT: Product = {
    id: 'p1',
    storeId: 's1',
    store: { id: 's1', slug: 'del-lanches', name: 'Del Lanches', isOpen: true },
    name: 'X-Frango',
    description: '',
    price: 20,
    originalPrice: null,
    discount: 0,
    image: '',
    category: 'lanchonetes',
    unit: 'un',
    isAvailable: true,
    isOrganic: false,
    isActive: true,
    optionGroups: [],
    rating: 4.5,
    reviewCount: 2,
    createdAt: '',
    updatedAt: '',
}

const review = (id: string, changes: Partial<Review> = {}): Review => ({
    id,
    author: 'Ana S.',
    rating: 5,
    comment: 'Chegou quentinho',
    reply: null,
    createdAt: '2026-12-20T15:00:00.000Z',
    ...changes,
})

const page = (changes: Partial<ProductReviews> = {}): ProductReviews => ({
    items: [
        review('r1', {
            reply: { text: 'Volte sempre!', at: '2026-12-21T15:00:00.000Z' },
        }),
        review('r2', { author: 'Bruno', rating: 4, comment: '' }),
    ],
    total: 2,
    page: 1,
    limit: 5,
    summary: {
        average: 4.5,
        count: 2,
        stars: [
            { rating: 5, count: 1 },
            { rating: 4, count: 1 },
            { rating: 3, count: 0 },
            { rating: 2, count: 0 },
            { rating: 1, count: 0 },
        ],
    },
    store: { average: 4.8, count: 32 },
    ...changes,
})

const EMPTY = page({
    items: [],
    total: 0,
    summary: { average: 0, count: 0, stars: [] },
    store: { average: 0, count: 0 },
})

beforeEach(() => {
    vi.mocked(getProduct).mockResolvedValue(PRODUCT)
    vi.mocked(listProducts).mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 6,
    })
    vi.mocked(listProductReviews).mockResolvedValue(page())
    // o jsdom não rola a página
    window.scrollTo = vi.fn()
    Element.prototype.scrollIntoView = vi.fn()
})

const renderPage = (addToCart = vi.fn()) =>
    render(
        <MemoryRouter initialEntries={['/products/p1']}>
            <AuthContext.Provider
                value={
                    {
                        user: null,
                        status: 'anonymous',
                    } as unknown as AuthContextType
                }
            >
                <CartContext.Provider
                    value={
                        { items: [], addToCart } as unknown as CartContextType
                    }
                >
                    <Routes>
                        <Route
                            path="/products/:id"
                            element={<ProductsPage />}
                        />
                    </Routes>
                </CartContext.Provider>
            </AuthContext.Provider>
        </MemoryRouter>
    )

describe('disponibilidade na página do produto', () => {
    const button = (name: string) =>
        screen.findByRole<HTMLButtonElement>('button', { name })

    it('disponível: dá para escolher a quantidade, sem falar em estoque', async () => {
        renderPage()
        const plus = await button('Aumentar quantidade')
        for (let i = 0; i < 7; i++) fireEvent.click(plus)

        expect(screen.getByText('8')).toBeTruthy()
        expect((await button('Adicionar ao carrinho')).disabled).toBe(false)
        expect(screen.queryByText(/indisponível|estoque/i)).toBeNull()
    })

    it('em falta: avisa e não deixa pedir', async () => {
        vi.mocked(getProduct).mockResolvedValue({
            ...PRODUCT,
            isAvailable: false,
        })
        renderPage()

        expect(await screen.findByText('Indisponível no momento.')).toBeTruthy()
        expect((await button('Adicionar ao carrinho')).disabled).toBe(true)
        expect((await button('Aumentar quantidade')).disabled).toBe(true)
    })
})

describe('adicionais na página do produto', () => {
    const ACAI: Product = {
        ...PRODUCT,
        name: 'Açaí',
        price: 15,
        optionGroups: [
            {
                id: 'g1',
                name: 'Tamanho',
                minChoices: 1,
                maxChoices: 1,
                options: [
                    { id: 'p', name: '300 ml', price: 0, isAvailable: true },
                    { id: 'g', name: '500 ml', price: 5, isAvailable: true },
                ],
            },
            {
                id: 'g2',
                name: 'Complementos',
                minChoices: 0,
                maxChoices: 2,
                options: [
                    { id: 'gr', name: 'Granola', price: 2, isAvailable: true },
                    { id: 'ba', name: 'Banana', price: 0, isAvailable: true },
                    { id: 'le', name: 'Leite', price: 2.5, isAvailable: true },
                    { id: 'me', name: 'Mel', price: 1, isAvailable: false },
                ],
            },
        ],
    }
    const option = (name: RegExp) =>
        screen.getByLabelText<HTMLInputElement>(name)
    const add = () =>
        fireEvent.click(screen.getByRole('button', { name: /^Adicionar R\$/ }))

    beforeEach(() => {
        vi.mocked(getProduct).mockResolvedValue(ACAI)
    })

    it('soma as escolhas no botão e põe no carrinho com elas', async () => {
        const addToCart = vi.fn()
        renderPage(addToCart)
        // o preço depende do tamanho
        expect(await screen.findByText('a partir de')).toBeTruthy()

        fireEvent.click(option(/500 ml/))
        fireEvent.click(option(/Granola/))
        fireEvent.click(
            screen.getByRole('button', { name: 'Aumentar quantidade' })
        )
        // (15 + 5 + 2) x 2
        expect(
            screen.getByRole('button', { name: 'Adicionar R$ 44,00' })
        ).toBeTruthy()
        add()
        expect(addToCart).toHaveBeenCalledWith(ACAI, 2, [
            { id: 'g', groupName: 'Tamanho', name: '500 ml', price: 5 },
            { id: 'gr', groupName: 'Complementos', name: 'Granola', price: 2 },
        ])
    })

    it('sem o obrigatório não entra: avisa e leva até o grupo', async () => {
        const addToCart = vi.fn()
        renderPage(addToCart)
        await screen.findByText('a partir de')
        fireEvent.click(option(/Granola/))
        add()

        expect(addToCart).not.toHaveBeenCalled()
        expect(screen.getByRole('alert').textContent).toBe(
            'Tamanho: escolha 1.'
        )
        expect(document.activeElement).toBe(
            screen.getByRole('group', { name: /^Tamanho/ })
        )

        // escolher tira o aviso
        fireEvent.click(option(/300 ml/))
        expect(screen.queryByRole('alert')).toBeNull()
        add()
        expect(addToCart).toHaveBeenCalledTimes(1)
    })

    it('escolha única troca; no máximo, as outras travam; em falta não marca', async () => {
        renderPage()
        await screen.findByText('a partir de')
        fireEvent.click(option(/300 ml/))
        fireEvent.click(option(/500 ml/))
        expect(option(/300 ml/).checked).toBe(false)
        expect(option(/500 ml/).checked).toBe(true)

        expect(option(/Mel/).disabled).toBe(true)
        fireEvent.click(option(/Granola/))
        expect(option(/Leite/).disabled).toBe(false)
        fireEvent.click(option(/Banana/))
        expect(option(/Leite/).disabled).toBe(true)
        // desmarcar libera
        fireEvent.click(option(/Banana/))
        expect(option(/Leite/).disabled).toBe(false)
    })

    it('com o obrigatório todo em falta, não dá para pedir', async () => {
        const [size, extras] = ACAI.optionGroups
        vi.mocked(getProduct).mockResolvedValue({
            ...ACAI,
            optionGroups: [
                {
                    ...size,
                    options: size.options.map((item) => ({
                        ...item,
                        isAvailable: false,
                    })),
                },
                extras,
            ],
        })
        renderPage()
        expect(await screen.findByText('Indisponível no momento.')).toBeTruthy()
        expect(
            screen.getByRole<HTMLButtonElement>('button', {
                name: /^Adicionar R\$/,
            }).disabled
        ).toBe(true)
    })
})

describe('avaliações na página do produto', () => {
    it('mostra a nota da loja ao lado do nome dela', async () => {
        renderPage()
        const badge = await screen.findByRole('img', {
            name: 'Nota da loja: 4,8 de 5, 32 avaliações',
        })
        expect(badge.parentElement?.textContent).toContain('Del Lanches')
    })

    it('mostra o resumo, os comentários e a resposta da loja', async () => {
        renderPage()
        expect(await screen.findByText('Chegou quentinho')).toBeTruthy()
        expect(screen.getByText('Ana S.')).toBeTruthy()
        expect(screen.getByText('Bruno')).toBeTruthy()
        expect(screen.getByText(/Resposta de Del Lanches/)).toBeTruthy()
        expect(screen.getByText('Volte sempre!')).toBeTruthy()
        expect(
            screen.getByRole('listitem', { name: 'Nota 5: 1 avaliação' })
        ).toBeTruthy()
        expect(
            screen.getByRole('listitem', { name: 'Nota 1: 0 avaliações' })
        ).toBeTruthy()
    })

    it('sem avaliações, explica como avaliar e não mostra nota da loja', async () => {
        vi.mocked(getProduct).mockResolvedValue({
            ...PRODUCT,
            rating: 0,
            reviewCount: 0,
        })
        vi.mocked(listProductReviews).mockResolvedValue(EMPTY)
        renderPage()
        expect(
            await screen.findByText(/Este produto ainda não tem avaliações/)
        ).toBeTruthy()
        expect(screen.queryByRole('img', { name: /Nota da loja/ })).toBeNull()
    })

    it('busca a próxima página de comentários', async () => {
        vi.mocked(listProductReviews).mockImplementation(
            async (_id, current) =>
                current === 1
                    ? page({ total: 6 })
                    : page({
                          items: [review('r6', { comment: 'A mais antiga' })],
                          total: 6,
                          page: 2,
                      })
        )
        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: '2' }))
        expect(await screen.findByText('A mais antiga')).toBeTruthy()
        expect(screen.queryByText('Chegou quentinho')).toBeNull()
    })

    it('se as avaliações falharem, o produto continua na tela', async () => {
        vi.mocked(listProductReviews).mockRejectedValueOnce(
            new ApiError(500, 'INTERNAL_ERROR', 'Erro interno do servidor.')
        )
        renderPage()
        expect(
            await screen.findByText('Não foi possível carregar as avaliações')
        ).toBeTruthy()
        expect(screen.getByRole('heading', { name: 'X-Frango' })).toBeTruthy()

        fireEvent.click(
            screen.getByRole('button', { name: 'Tentar novamente' })
        )
        await waitFor(() =>
            expect(screen.getByText('Chegou quentinho')).toBeTruthy()
        )
    })
})

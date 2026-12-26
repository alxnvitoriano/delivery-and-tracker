import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, OrderItem, OwnReview } from '../../types'
import { ApiError } from '../../services/api'
import { listOwnReviews, saveReview } from '../../services/reviews'
import OrderReviews from './OrderReviews'

// O cliente avalia, no pedido entregue, cada produto que recebeu.

vi.mock('../../services/reviews', () => ({
    listOwnReviews: vi.fn(),
    saveReview: vi.fn(),
}))

const item = (productId: string | null, name: string): OrderItem => ({
    productId,
    name,
    image: '',
    unit: 'un',
    options: [],
    price: 20,
    quantity: 1,
    total: 20,
})

const orderWith = (items: OrderItem[]) =>
    ({
        id: 'o1',
        status: 'DELIVERED',
        items,
        store: { id: 's1', slug: 'del-lanches', name: 'Del Lanches' },
    }) as unknown as Order

const ORDER = orderWith([
    item('p1', 'X-Frango'),
    item('p2', 'Suco'),
    item(null, 'Fora do cardápio'),
])

const REVIEW: OwnReview = {
    productId: 'p1',
    productName: 'X-Frango',
    rating: 3,
    comment: 'Demorou',
    reply: { text: 'Vamos melhorar!', at: '2026-12-21T15:00:00.000Z' },
    hidden: false,
    createdAt: '2026-12-20T15:00:00.000Z',
}

const button = (name: string) =>
    screen.getByRole<HTMLButtonElement>('button', { name })

describe('avaliar os produtos do pedido', () => {
    beforeEach(() => {
        vi.mocked(listOwnReviews).mockResolvedValue([])
    })

    it('envia a nota e o comentário, e mostra a avaliação no lugar do botão', async () => {
        vi.mocked(saveReview).mockResolvedValue({
            ...REVIEW,
            rating: 5,
            comment: 'Muito bom',
            reply: null,
        })
        render(<OrderReviews order={ORDER} />)
        await waitFor(() =>
            expect(button('Avaliar X-Frango').disabled).toBe(false)
        )
        fireEvent.click(button('Avaliar X-Frango'))

        // sem a nota não envia
        expect(button('Enviar avaliação').disabled).toBe(true)
        fireEvent.click(
            screen.getByRole('radio', { name: '5 de 5: Muito bom' })
        )
        fireEvent.change(screen.getByLabelText('Comentário (opcional)'), {
            target: { value: '  Muito bom ' },
        })
        fireEvent.click(button('Enviar avaliação'))

        expect(await screen.findByText('Muito bom')).toBeTruthy()
        expect(saveReview).toHaveBeenCalledWith('p1', {
            rating: 5,
            comment: 'Muito bom',
        })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(button('Mudar a avaliação de X-Frango')).toBeTruthy()
        expect(button('Avaliar Suco')).toBeTruthy()
    })

    it('mostra a avaliação já dada com a resposta da loja, e abre com ela para mudar', async () => {
        vi.mocked(listOwnReviews).mockResolvedValue([REVIEW])
        render(<OrderReviews order={ORDER} />)
        expect(await screen.findByText('Demorou')).toBeTruthy()
        expect(screen.getByText('Vamos melhorar!')).toBeTruthy()

        fireEvent.click(button('Mudar a avaliação de X-Frango'))
        expect(
            screen.getByRole<HTMLInputElement>('radio', {
                name: '3 de 5: Regular',
            }).checked
        ).toBe(true)
        expect(
            screen.getByLabelText<HTMLTextAreaElement>('Comentário (opcional)')
                .value
        ).toBe('Demorou')
    })

    it('se a API recusar, o motivo aparece e nada se perde', async () => {
        vi.mocked(saveReview).mockRejectedValue(
            new ApiError(
                400,
                'INVALID_OPERATION',
                'Só dá para avaliar um produto depois de recebê-lo.'
            )
        )
        render(<OrderReviews order={ORDER} />)
        await waitFor(() => expect(button('Avaliar Suco').disabled).toBe(false))
        fireEvent.click(button('Avaliar Suco'))
        fireEvent.click(
            screen.getByRole('radio', { name: '1 de 5: Muito ruim' })
        )
        fireEvent.click(button('Enviar avaliação'))
        expect((await screen.findByRole('alert')).textContent).toContain(
            'depois de recebê-lo'
        )
        expect(
            screen.getByRole<HTMLInputElement>('radio', {
                name: '1 de 5: Muito ruim',
            }).checked
        ).toBe(true)
    })

    it('o produto pedido duas vezes, com adicionais diferentes, é avaliado uma vez', async () => {
        const order = orderWith([
            {
                ...item('p1', 'Açaí'),
                options: [{ groupName: 'Tamanho', name: '500 ml', price: 5 }],
            },
            item('p1', 'Açaí'),
        ])
        render(<OrderReviews order={order} />)
        await waitFor(() => expect(button('Avaliar Açaí').disabled).toBe(false))
    })

    it('avisa quando a plataforma ocultou a avaliação', async () => {
        vi.mocked(listOwnReviews).mockResolvedValue([
            { ...REVIEW, hidden: true },
        ])
        render(<OrderReviews order={ORDER} />)
        expect(await screen.findByText(/Ocultada pela plataforma/)).toBeTruthy()
    })

    it('não oferece avaliar o produto que deixou de existir', () => {
        const { container } = render(
            <OrderReviews order={orderWith([item(null, 'Fora do cardápio')])} />
        )
        expect(container.childElementCount).toBe(0)
    })
})

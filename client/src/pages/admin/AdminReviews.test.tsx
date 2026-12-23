import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PanelReview, PanelStore } from '../../types'
import {
    PanelStoreContext,
    type PanelStoreContextType,
} from '../../context/usePanelStore'
import { ApiError } from '../../services/api'
import {
    listPanelReviews,
    replyReview,
    setReviewHidden,
} from '../../services/reviews'
import AdminReviews from './AdminReviews'

// Avaliações no painel: a loja responde; só a plataforma oculta.

vi.mock('../../services/reviews', () => ({
    listPanelReviews: vi.fn(),
    replyReview: vi.fn(),
    setReviewHidden: vi.fn(),
}))

const REVIEW: PanelReview = {
    id: 'r1',
    author: 'Ana S.',
    rating: 2,
    comment: 'Veio frio',
    reply: null,
    createdAt: '2026-12-20T15:00:00.000Z',
    product: { id: 'p1', name: 'X-Frango', image: '' },
    hidden: false,
}

const REPLIED: PanelReview = {
    ...REVIEW,
    reply: { text: 'Desculpe!', at: '2026-12-21T15:00:00.000Z' },
}

const showReviews = (items: PanelReview[]) =>
    vi.mocked(listPanelReviews).mockResolvedValue({
        items,
        total: items.length,
        page: 1,
        limit: 10,
    })

const renderPage = ({ isPlatformAdmin = false } = {}) =>
    render(
        <MemoryRouter>
            <PanelStoreContext.Provider
                value={
                    {
                        base: isPlatformAdmin ? '/admin' : '/painel',
                        isPlatformAdmin,
                        storeId: 's1',
                        store: { id: 's1', name: 'Del Lanches' } as PanelStore,
                    } as PanelStoreContextType
                }
            >
                <AdminReviews />
            </PanelStoreContext.Provider>
        </MemoryRouter>
    )

const click = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }))

describe('avaliações no painel', () => {
    beforeEach(() => {
        window.scrollTo = vi.fn()
        showReviews([REVIEW])
    })

    it('lista as da loja e publica a resposta', async () => {
        vi.mocked(replyReview).mockResolvedValue(REPLIED)
        renderPage()
        expect(await screen.findByText('Veio frio')).toBeTruthy()
        expect(screen.getByText('1 avaliação')).toBeTruthy()
        expect(vi.mocked(listPanelReviews).mock.calls[0][0]).toEqual({
            storeId: 's1',
            page: 1,
            limit: 10,
        })

        click('Responder')
        fireEvent.change(screen.getByLabelText('Resposta para Ana S.'), {
            target: { value: ' Desculpe! ' },
        })
        click('Publicar resposta')

        expect(await screen.findByText(/Resposta de Del Lanches/)).toBeTruthy()
        expect(replyReview).toHaveBeenCalledWith('r1', 'Desculpe!')
        expect(
            screen.getByRole('button', { name: 'Editar resposta' })
        ).toBeTruthy()
    })

    it('se a resposta falhar, o texto continua no campo', async () => {
        vi.mocked(replyReview).mockRejectedValue(
            new ApiError(500, 'INTERNAL_ERROR', 'Erro interno do servidor.')
        )
        renderPage()
        await screen.findByText('Veio frio')
        click('Responder')
        const field = screen.getByLabelText<HTMLTextAreaElement>(
            'Resposta para Ana S.'
        )
        fireEvent.change(field, { target: { value: 'Desculpe!' } })
        click('Publicar resposta')
        expect((await screen.findByRole('alert')).textContent).toContain(
            'Erro interno'
        )
        expect(field.value).toBe('Desculpe!')
    })

    it('filtra as que esperam resposta', async () => {
        renderPage()
        await screen.findByText('Veio frio')
        showReviews([])
        click('Sem resposta')
        expect(
            await screen.findByText('Nenhuma avaliação esperando resposta.')
        ).toBeTruthy()
        expect(vi.mocked(listPanelReviews).mock.lastCall?.[0]).toEqual({
            storeId: 's1',
            unanswered: true,
            page: 1,
            limit: 10,
        })
    })

    it('a loja não tem como ocultar nem apagar', async () => {
        renderPage()
        await screen.findByText('Veio frio')
        expect(
            screen.queryByRole('button', { name: /ocultar|apagar/i })
        ).toBeNull()
    })

    it('o admin oculta depois de confirmar', async () => {
        vi.mocked(setReviewHidden).mockResolvedValue({
            ...REVIEW,
            hidden: true,
        })
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
        renderPage({ isPlatformAdmin: true })
        await screen.findByText('Veio frio')

        click('Ocultar')
        expect(setReviewHidden).not.toHaveBeenCalled()

        confirm.mockReturnValue(true)
        click('Ocultar')
        await waitFor(() =>
            expect(screen.getByText('Oculta pela plataforma')).toBeTruthy()
        )
        expect(setReviewHidden).toHaveBeenCalledWith('r1', true)
        expect(
            screen.getByRole('button', { name: 'Mostrar de novo' })
        ).toBeTruthy()
    })
})

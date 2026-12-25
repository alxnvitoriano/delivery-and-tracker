import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FeeReport } from '../../types'
import { ApiError } from '../../services/api'
import { getFeeReport } from '../../services/orders'
import { currentMonth, monthLabel, shiftMonth } from '../../utils/revenue'
import AdminFees from './AdminFees'

// Taxas da plataforma: quanto cada loja deve no mês.

vi.mock('../../services/orders', () => ({ getFeeReport: vi.fn() }))

const reportOf = (
    month: string,
    stores: FeeReport['stores'] = []
): FeeReport => ({
    month,
    total: stores.reduce((sum, { total }) => sum + total, 0),
    platformFee: stores.reduce((sum, { platformFee }) => sum + platformFee, 0),
    orders: stores.reduce((sum, { orders }) => sum + orders, 0),
    stores,
})

const STORES: FeeReport['stores'] = [
    {
        id: 's1',
        slug: 'del-lanches',
        name: 'Del Lanches',
        total: 1250.5,
        platformFee: 39.6,
        orders: 40,
    },
    {
        id: 's2',
        slug: 'acai',
        name: 'Açaí da Praia',
        total: 28,
        platformFee: 0.99,
        orders: 1,
    },
]

const button = (name: string) =>
    screen.getByRole<HTMLButtonElement>('button', { name })

describe('taxas das lojas', () => {
    beforeEach(() => {
        // só o mês atual tem entregas
        vi.mocked(getFeeReport).mockImplementation(async (month) =>
            reportOf(month, month === currentMonth() ? STORES : [])
        )
    })

    it('abre no mês atual, com o total e o valor de cada loja', async () => {
        render(<AdminFees />)

        expect(await screen.findByText('R$ 40,59')).toBeTruthy()
        expect(screen.getByText('41 pedidos entregues')).toBeTruthy()
        expect(screen.getByText(monthLabel(currentMonth()))).toBeTruthy()
        expect(
            screen.getAllByRole('listitem').map((item) => item.textContent)
        ).toEqual([
            'Del Lanches40 pedidos entregues · R$ 1.250,50 em vendasR$ 39,60',
            'Açaí da Praia1 pedido entregue · R$ 28,00 em vendasR$ 0,99',
        ])
    })

    it('volta e avança os meses, sem passar do atual', async () => {
        render(<AdminFees />)
        await screen.findByText('R$ 40,59')
        expect(button('Próximo mês').disabled).toBe(true)

        fireEvent.click(button('Mês anterior'))
        expect(
            await screen.findByText('Nenhum pedido entregue neste mês.')
        ).toBeTruthy()
        expect(getFeeReport).toHaveBeenLastCalledWith(
            shiftMonth(currentMonth(), -1),
            expect.any(AbortSignal)
        )

        fireEvent.click(button('Próximo mês'))
        expect(await screen.findByText('R$ 40,59')).toBeTruthy()
        expect(button('Próximo mês').disabled).toBe(true)
    })

    it('se falhar, deixa tentar de novo', async () => {
        vi.mocked(getFeeReport).mockRejectedValueOnce(
            new ApiError(500, 'INTERNAL', 'Erro interno.')
        )
        render(<AdminFees />)

        fireEvent.click(
            await screen.findByRole('button', { name: 'Tentar novamente' })
        )
        expect(await screen.findByText('R$ 40,59')).toBeTruthy()
    })
})

describe('meses', () => {
    it('muda de mês na virada do ano', () => {
        expect(shiftMonth('2026-12', 1)).toBe('2027-01')
        expect(shiftMonth('2027-01', -1)).toBe('2026-12')
        expect(monthLabel('2026-12')).toBe('dezembro de 2026')
    })
})

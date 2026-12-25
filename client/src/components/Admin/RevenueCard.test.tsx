import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Revenue, RevenueGrouping, RevenuePeriod } from '../../types'
import { ApiError } from '../../services/api'
import { getRevenue } from '../../services/orders'
import { formatAxisPrice } from '../../utils/pricing'
import { axisTicks } from '../../utils/revenue'
import RevenueCard from './RevenueCard'

// Faturamento no painel: por dia, semana ou mês, em gráfico ou tabela.

vi.mock('../../services/orders', () => ({ getRevenue: vi.fn() }))

const period = (
    start: string,
    end: string,
    total: number,
    orders: number
): RevenuePeriod => ({
    start,
    end,
    total,
    // R$ 0,99 por pedido
    platformFee: Math.round(orders * 99) / 100,
    orders,
})

const PERIODS: Record<RevenueGrouping, RevenuePeriod[]> = {
    day: [
        period('2026-12-21', '2026-12-21', 80, 2),
        period('2026-12-22', '2026-12-22', 0, 0),
        period('2026-12-23', '2026-12-23', 45.5, 1),
    ],
    week: [
        period('2026-12-14', '2026-12-20', 300, 6),
        period('2026-12-21', '2026-12-27', 125.5, 3),
    ],
    month: [
        period('2026-11-01', '2026-11-30', 1000, 20),
        period('2026-12-01', '2026-12-31', 425.5, 9),
    ],
}

const revenueOf = (
    groupBy: RevenueGrouping,
    periods = PERIODS[groupBy]
): Revenue => ({
    groupBy,
    total: periods.reduce((sum, { total }) => sum + total, 0),
    platformFee: periods.reduce((sum, { platformFee }) => sum + platformFee, 0),
    orders: periods.reduce((sum, { orders }) => sum + orders, 0),
    periods,
})

const button = (name: string | RegExp) => screen.getByRole('button', { name })

describe('faturamento no painel', () => {
    beforeEach(() => {
        vi.mocked(getRevenue).mockImplementation(async ({ groupBy }) =>
            revenueOf(groupBy)
        )
    })

    it('abre por dia, com o total, os pedidos e a média', async () => {
        render(<RevenueCard storeId="s1" />)

        expect(await screen.findByText('R$ 125,50')).toBeTruthy()
        expect(screen.getByText('Últimos 30 dias')).toBeTruthy()
        expect(screen.getByText('R$ 41,83')).toBeTruthy()
        expect(button('Diário').getAttribute('aria-pressed')).toBe('true')
        expect(getRevenue).toHaveBeenCalledWith(
            { storeId: 's1', groupBy: 'day' },
            expect.any(AbortSignal)
        )
        expect(
            button(
                'segunda-feira, 21 de dezembro: R$ 80,00, 2 pedidos entregues'
            )
        ).toBeTruthy()
        // o dia de hoje ainda não acabou
        expect(
            button(
                'quarta-feira, 23 de dezembro (até agora): R$ 45,50, 1 pedido entregue'
            )
        ).toBeTruthy()
    })

    it('mostra a taxa de serviço fora do faturamento da loja', async () => {
        render(<RevenueCard storeId="s1" />)

        // 3 pedidos entregues: o faturamento é só a parte da loja
        expect(
            await screen.findByText(
                'Fora do faturamento: R$ 2,97 de taxa de serviço, pagos pelos clientes ao MucuriFood.'
            )
        ).toBeTruthy()
        expect(screen.getByText('R$ 125,50')).toBeTruthy()
    })

    it('troca para semanal e mensal', async () => {
        render(<RevenueCard storeId="s1" />)
        await screen.findByText('Últimos 30 dias')

        fireEvent.click(button('Semanal'))
        expect(await screen.findByText('Últimas 12 semanas')).toBeTruthy()
        expect(
            button('14/12 a 20/12: R$ 300,00, 6 pedidos entregues')
        ).toBeTruthy()

        fireEvent.click(button('Mensal'))
        expect(await screen.findByText('Últimos 12 meses')).toBeTruthy()
        expect(
            button('novembro de 2026: R$ 1.000,00, 20 pedidos entregues')
        ).toBeTruthy()
        expect(button('Mensal').getAttribute('aria-pressed')).toBe('true')
    })

    it('mostra o valor da coluna tocada e anda com as setas', async () => {
        render(<RevenueCard storeId="s1" />)
        const first = await screen.findByRole('button', { name: /21 de dez/ })

        fireEvent.click(first)
        expect(screen.getByText('R$ 80,00')).toBeTruthy()

        first.focus()
        fireEvent.keyDown(first, { key: 'End' })
        expect(document.activeElement).toBe(button(/23 de dez/))
        expect(screen.getByText('R$ 45,50')).toBeTruthy()

        fireEvent.keyDown(button(/23 de dez/), { key: 'ArrowLeft' })
        expect(document.activeElement).toBe(button(/22 de dez/))
        expect(screen.getByText('0 pedidos entregues')).toBeTruthy()
    })

    it('mostra os mesmos números em tabela, do mais recente ao mais antigo', async () => {
        render(<RevenueCard storeId="s1" />)
        await screen.findByText('Últimos 30 dias')

        fireEvent.click(button('Ver em tabela'))
        const rows = screen.getAllByRole('row').slice(1)
        expect(rows.map((row) => row.textContent)).toEqual([
            'quarta-feira, 23 de dezembro (até agora)1R$ 45,50R$ 0,99',
            'terça-feira, 22 de dezembro0R$ 0,00R$ 0,00',
            'segunda-feira, 21 de dezembro2R$ 80,00R$ 1,98',
        ])
        fireEvent.click(button('Ver em gráfico'))
        expect(screen.queryByRole('table')).toBeNull()
    })

    it('loja sem entregas vê um aviso no lugar do gráfico', async () => {
        vi.mocked(getRevenue).mockResolvedValue(
            revenueOf('day', [period('2026-12-23', '2026-12-23', 0, 0)])
        )
        render(<RevenueCard storeId="s1" />)

        expect(
            await screen.findByText('Nenhum pedido entregue neste período.')
        ).toBeTruthy()
        expect(screen.queryByRole('button', { name: /tabela/ })).toBeNull()
    })

    it('se falhar, deixa tentar de novo', async () => {
        vi.mocked(getRevenue).mockRejectedValueOnce(
            new ApiError(500, 'INTERNAL', 'Erro interno.')
        )
        render(<RevenueCard storeId="s1" />)

        fireEvent.click(
            await screen.findByRole('button', { name: 'Tentar novamente' })
        )
        await waitFor(() => expect(screen.getByText('R$ 125,50')).toBeTruthy())
    })
})

describe('eixo do gráfico', () => {
    it('usa valores redondos que passam do maior', () => {
        expect(axisTicks(80)).toEqual([0, 20, 40, 60, 80])
        expect(axisTicks(1234)).toEqual([0, 500, 1000, 1500])
        expect(axisTicks(0.5)).toEqual([0, 1])
    })

    it('encurta os valores grandes', () => {
        expect(formatAxisPrice(1500, 2000)).toBe('R$ 1.500')
        expect(formatAxisPrice(15000, 20000).replace(/\s/g, ' ')).toBe(
            'R$ 15 mil'
        )
    })
})

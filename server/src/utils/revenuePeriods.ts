// Períodos do gráfico de faturamento. Os dias são textos AAAA-MM-DD no horário
// de Brasília, igual para todas as lojas: uma entrega às 22h conta no mesmo dia,
// embora em UTC já seja o dia seguinte.
export const BUSINESS_TIME_ZONE = 'America/Sao_Paulo'

export const REVENUE_GROUPINGS = ['day', 'week', 'month'] as const
export type RevenueGrouping = (typeof REVENUE_GROUPINGS)[number]

// quantos períodos o gráfico mostra, contando o atual
const PERIOD_COUNT: Record<RevenueGrouping, number> = { day: 30, week: 12, month: 12 }

export interface DayRange {
    // primeiro e último dia do período, os dois inclusive
    start: string
    end: string
}

export interface RevenueSum {
    // parte da loja: produtos e entrega
    totalCents: number
    // taxa de serviço da plataforma, fora do total
    platformFeeCents: number
    orders: number
}

export interface DailyRevenue extends RevenueSum {
    day: string
}

export type RevenuePeriod = DayRange & RevenueSum

// en-CA escreve a data como AAAA-MM-DD
const businessDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
})

export const businessDay = (date: Date): string => businessDate.format(date)

// contas de calendário em UTC, sem hora: nenhum fuso ou horário de verão atrapalha
const toDay = (year: number, month: number, day: number): string =>
    new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)

// Do período mais antigo ao atual. A semana vai de segunda a domingo.
export const revenuePeriods = (today: string, grouping: RevenueGrouping): DayRange[] => {
    const date = new Date(`${today}T00:00:00Z`)
    const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()]
    // dias desde a última segunda-feira (getUTCDay: domingo é 0)
    const sinceMonday = (date.getUTCDay() + 6) % 7

    const range = (ago: number): DayRange => {
        if (grouping === 'month') return { start: toDay(year, month - ago, 1), end: toDay(year, month - ago + 1, 0) }
        if (grouping === 'week') {
            const monday = day - sinceMonday - 7 * ago
            return { start: toDay(year, month, monday), end: toDay(year, month, monday + 6) }
        }
        return { start: toDay(year, month, day - ago), end: toDay(year, month, day - ago) }
    }
    const count = PERIOD_COUNT[grouping]
    return Array.from({ length: count }, (_, index) => range(count - 1 - index))
}

// do primeiro ao último dia de um mês (AAAA-MM)
export const monthRange = (month: string): DayRange => {
    const [year, number] = month.split('-').map(Number)
    return { start: `${month}-01`, end: toDay(year, number, 0) }
}

// Soma os dias em cada período; período sem venda fica com zero
export const sumByPeriod = (days: readonly DailyRevenue[], periods: readonly DayRange[]): RevenuePeriod[] =>
    periods.map(({ start, end }) => {
        // AAAA-MM-DD: a ordem do texto é a ordem das datas
        const inside = days.filter(({ day }) => day >= start && day <= end)
        return {
            start,
            end,
            totalCents: inside.reduce((sum, { totalCents }) => sum + totalCents, 0),
            platformFeeCents: inside.reduce((sum, { platformFeeCents }) => sum + platformFeeCents, 0),
            orders: inside.reduce((sum, { orders }) => sum + orders, 0),
        }
    })

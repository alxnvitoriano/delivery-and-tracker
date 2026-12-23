import type { RevenueGrouping, RevenuePeriod } from '../types'

export const GROUPINGS: {
    value: RevenueGrouping
    label: string
    // quanto tempo o gráfico mostra (a API decide)
    range: string
}[] = [
    { value: 'day', label: 'Diário', range: 'Últimos 30 dias' },
    { value: 'week', label: 'Semanal', range: 'Últimas 12 semanas' },
    { value: 'month', label: 'Mensal', range: 'Últimos 12 meses' },
]

// Os dias vêm prontos da API (AAAA-MM-DD, horário de Brasília): em UTC, o fuso
// do aparelho não muda a data
const dayFormatter = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat('pt-BR', {
        ...options,
        timeZone: 'UTC',
    })
    return (day: string) => formatter.format(new Date(`${day}T00:00:00Z`))
}

const shortDay = dayFormatter({ day: '2-digit', month: '2-digit' })
const fullDay = dayFormatter({
    weekday: 'long',
    day: 'numeric',
    month: 'long',
})
const shortMonth = dayFormatter({ month: 'short' })
const fullMonth = dayFormatter({ month: 'long', year: 'numeric' })

type Range = Pick<RevenuePeriod, 'start' | 'end'>

// embaixo da coluna: 23/12 (a semana mostra a segunda-feira) ou dez
export const axisLabel = (grouping: RevenueGrouping, { start }: Range) =>
    grouping === 'month' ? shortMonth(start).replace('.', '') : shortDay(start)

// por extenso: quarta-feira, 23 de dezembro; 21/12 a 27/12; dezembro de 2026
export const periodLabel = (
    grouping: RevenueGrouping,
    { start, end }: Range
) => {
    if (grouping === 'month') return fullMonth(start)
    if (grouping === 'week') return `${shortDay(start)} a ${shortDay(end)}`
    return fullDay(start)
}

// Valores redondos para o eixo, de zero até passar do maior: 0, 50, 100
export const axisTicks = (max: number) => {
    const rough = Math.max(max / 4, 1)
    const magnitude = 10 ** Math.floor(Math.log10(rough))
    const step =
        magnitude * ([1, 2, 5].find((n) => n * magnitude >= rough) ?? 10)
    const count = Math.max(1, Math.ceil(max / step))
    return Array.from({ length: count + 1 }, (_, index) => index * step)
}

export const formatDeliveredCount = (count: number) =>
    `${count} ${count === 1 ? 'pedido entregue' : 'pedidos entregues'}`

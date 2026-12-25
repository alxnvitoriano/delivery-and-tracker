import { useRef, useState, type KeyboardEvent } from 'react'
import type { Revenue, RevenueGrouping } from '../../types'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { getRevenue } from '../../services/orders'
import { formatAxisPrice, formatPrice } from '../../utils/pricing'
import {
    GROUPINGS,
    axisLabel,
    axisTicks,
    formatDeliveredCount,
    periodLabel,
} from '../../utils/revenue'
import LoadError from '../LoadError'
import Loading from '../Loading'

// de quantas em quantas colunas vai um rótulo, para caber no celular
const LABEL_EVERY: Record<RevenueGrouping, number> = {
    day: 5,
    week: 2,
    month: 1,
}

const toggleClass = (isActive: boolean) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
        isActive
            ? 'bg-app-green text-white'
            : 'bg-app-cream text-app-text-light hover:bg-app-cream-dark'
    }`

// Faturamento da loja aberta no painel, por dia, semana ou mês
export default function RevenueCard({ storeId }: { storeId: string }) {
    const [groupBy, setGroupBy] = useState<RevenueGrouping>('day')
    const [asTable, setAsTable] = useState(false)
    const { data, error, loading, lastData, reload } = useRemoteData(
        `panel-revenue:${storeId}:${groupBy}`,
        (signal) => getRevenue({ storeId, groupBy }, signal)
    )
    // o gráfico anterior continua na tela enquanto o novo chega
    const revenue = data ?? lastData

    return (
        <section
            aria-labelledby="revenue-title"
            className="border-app-border rounded-2xl border bg-white"
        >
            <div className="border-app-border flex flex-wrap items-center justify-between gap-4 border-b px-6 py-5">
                <div>
                    <h2
                        id="revenue-title"
                        className="text-lg font-semibold text-zinc-900"
                    >
                        Faturamento
                    </h2>
                    <p className="text-app-text-light text-sm">
                        Pedidos entregues, com a taxa de entrega
                    </p>
                </div>
                <div
                    role="group"
                    aria-label="Agrupar faturamento"
                    className="flex gap-2"
                >
                    {GROUPINGS.map(({ value, label }) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={groupBy === value}
                            onClick={() => setGroupBy(value)}
                            className={toggleClass(groupBy === value)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>
            {error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar o faturamento"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !revenue ? (
                <Loading />
            ) : (
                <div
                    aria-busy={loading}
                    className={`p-6 transition-opacity ${loading ? 'opacity-60' : ''}`}
                >
                    <Figures revenue={revenue} />
                    {revenue.orders === 0 ? (
                        <p className="py-12 text-center text-sm text-zinc-500">
                            Nenhum pedido entregue neste período.
                        </p>
                    ) : (
                        <>
                            {asTable ? (
                                <RevenueTable revenue={revenue} />
                            ) : (
                                <RevenueChart
                                    key={revenue.groupBy}
                                    revenue={revenue}
                                />
                            )}
                            <button
                                type="button"
                                onClick={() => setAsTable(!asTable)}
                                className="text-app-orange-dark mt-4 text-sm font-medium hover:underline"
                            >
                                {asTable ? 'Ver em gráfico' : 'Ver em tabela'}
                            </button>
                        </>
                    )}
                </div>
            )}
        </section>
    )
}

function Figure({ label, value }: { label: string; value: string | number }) {
    return (
        <div>
            <dt className="text-app-text-light text-sm">{label}</dt>
            <dd className="text-xl font-semibold text-zinc-900">{value}</dd>
        </div>
    )
}

function Figures({ revenue }: { revenue: Revenue }) {
    const { groupBy, total, platformFee, orders } = revenue
    return (
        <div className="mb-8 space-y-4">
            <dl className="flex flex-wrap items-end gap-x-10 gap-y-4">
                <div>
                    <dt className="text-app-text-light text-sm">
                        {
                            GROUPINGS.find(({ value }) => value === groupBy)
                                ?.range
                        }
                    </dt>
                    <dd className="text-3xl font-semibold text-zinc-900">
                        {formatPrice(total)}
                    </dd>
                </div>
                <Figure
                    label="Pedidos entregues"
                    value={orders}
                />
                <Figure
                    label="Média por pedido"
                    value={orders > 0 ? formatPrice(total / orders) : '—'}
                />
            </dl>
            {/* como o total se divide */}
            <dl className="flex flex-wrap gap-x-10 gap-y-4">
                <Figure
                    label="Fica com a loja"
                    value={formatPrice(total - platformFee)}
                />
                <Figure
                    label="Taxa do MucuriFood"
                    value={formatPrice(platformFee)}
                />
            </dl>
        </div>
    )
}

// o último período ainda não acabou
const labelOf = ({ groupBy, periods }: Revenue, index: number) =>
    `${periodLabel(groupBy, periods[index])}${
        index === periods.length - 1 ? ' (até agora)' : ''
    }`

// Uma coluna por período. Passar o mouse, tocar ou usar as setas mostra o valor.
function RevenueChart({ revenue }: { revenue: Revenue }) {
    const { groupBy, periods } = revenue
    const last = periods.length - 1
    const [active, setActive] = useState<number | null>(null)
    const columns = useRef<(HTMLButtonElement | null)[]>([])

    const ticks = axisTicks(Math.max(...periods.map(({ total }) => total)))
    const top = ticks[ticks.length - 1]
    const heightOf = (value: number) => `${(value / top) * 100}%`

    // Tab entra no gráfico uma vez só; as setas andam pelas colunas
    const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setActive(null)
        const from = active ?? last
        const target = {
            ArrowLeft: Math.max(0, from - 1),
            ArrowRight: Math.min(last, from + 1),
            Home: 0,
            End: last,
        }[event.key]
        if (target === undefined) return
        event.preventDefault()
        columns.current[target]?.focus()
    }

    // a dica anda junto com a coluna sem sair pelos lados do gráfico
    const position = active === null ? 0 : ((active + 0.5) / (last + 1)) * 100

    return (
        <div className="flex gap-3">
            {/* EIXO DOS VALORES */}
            <div
                aria-hidden
                className="text-app-text-light flex h-52 flex-col-reverse justify-between text-right text-xs whitespace-nowrap tabular-nums"
            >
                {ticks.map((tick) => (
                    <span
                        key={tick}
                        className="flex h-0 items-center justify-end"
                    >
                        {formatAxisPrice(tick, top)}
                    </span>
                ))}
            </div>

            <div className="min-w-0 flex-1">
                <div className="relative h-52">
                    <div
                        aria-hidden
                        className="absolute inset-0 flex flex-col-reverse justify-between"
                    >
                        {ticks.map((tick) => (
                            <div
                                key={tick}
                                className="border-app-border h-0 border-t"
                            />
                        ))}
                    </div>
                    <div
                        role="group"
                        aria-label="Gráfico de faturamento. Use as setas para ver cada período."
                        onKeyDown={handleKeyDown}
                        onPointerLeave={() => setActive(null)}
                        className="absolute inset-0 flex"
                    >
                        {periods.map((period, index) => (
                            <button
                                key={period.start}
                                ref={(node) => {
                                    columns.current[index] = node
                                }}
                                type="button"
                                tabIndex={index === (active ?? last) ? 0 : -1}
                                aria-label={`${labelOf(revenue, index)}: ${formatPrice(period.total)}, ${formatDeliveredCount(period.orders)}`}
                                onPointerEnter={() => setActive(index)}
                                onFocus={() => setActive(index)}
                                onBlur={() => setActive(null)}
                                // no toque, o dedo sai da coluna antes do clique
                                onClick={() => setActive(index)}
                                className="flex h-full min-w-0 flex-1 items-end justify-center px-px"
                            >
                                <span
                                    style={{ height: heightOf(period.total) }}
                                    className={`w-full max-w-6 rounded-t transition-colors ${
                                        period.total > 0 ? 'min-h-0.5' : ''
                                    } ${
                                        index === active
                                            ? 'bg-app-orange'
                                            : 'bg-app-orange-dark'
                                    }`}
                                />
                            </button>
                        ))}
                    </div>
                    {active !== null && (
                        <div
                            aria-hidden
                            style={{
                                left: `${position}%`,
                                transform: `translateX(-${position}%)`,
                                // na coluna alta a dica desce, para não cobrir os totais
                                bottom: `min(${heightOf(periods[active].total)} + 8px, 100% - 44px)`,
                            }}
                            className="border-app-border pointer-events-none absolute z-10 rounded-lg border bg-white px-3 py-2 text-xs whitespace-nowrap shadow-md"
                        >
                            <p className="text-sm font-semibold text-zinc-900">
                                {formatPrice(periods[active].total)}
                            </p>
                            <p className="text-app-text-light">
                                {labelOf(revenue, active)}
                            </p>
                            <p className="text-app-text-light">
                                {formatDeliveredCount(periods[active].orders)}
                            </p>
                        </div>
                    )}
                </div>

                {/* DATAS */}
                <div
                    aria-hidden
                    className="text-app-text-light mt-2 flex h-4 text-xs"
                >
                    {periods.map((period, index) => (
                        <span
                            key={period.start}
                            className="flex min-w-0 flex-1 justify-center whitespace-nowrap"
                        >
                            {(last - index) % LABEL_EVERY[groupBy] === 0 &&
                                axisLabel(groupBy, period)}
                        </span>
                    ))}
                </div>
            </div>
        </div>
    )
}

// Os mesmos números do gráfico, do período mais recente ao mais antigo. No
// celular a taxa não cabe; o total dela está acima.
function RevenueTable({ revenue }: { revenue: Revenue }) {
    const rows = revenue.periods
        .map((period, index) => ({ ...period, label: labelOf(revenue, index) }))
        .reverse()
    return (
        <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-left text-sm">
                <thead className="bg-app-cream sticky top-0 text-xs font-semibold text-zinc-500 uppercase">
                    <tr>
                        <th className="px-3 py-3">Período</th>
                        <th className="px-3 py-3 text-right">Pedidos</th>
                        <th className="px-3 py-3 text-right">Faturamento</th>
                        <th className="px-3 py-3 text-right max-sm:hidden">
                            Taxa
                        </th>
                    </tr>
                </thead>
                <tbody className="divide-app-border divide-y">
                    {rows.map((row) => (
                        <tr key={row.start}>
                            <td className="px-3 py-3 text-zinc-700">
                                {row.label}
                            </td>
                            <td className="px-3 py-3 text-right text-zinc-500 tabular-nums">
                                {row.orders}
                            </td>
                            <td className="px-3 py-3 text-right font-medium whitespace-nowrap text-zinc-900 tabular-nums">
                                {formatPrice(row.total)}
                            </td>
                            <td className="px-3 py-3 text-right whitespace-nowrap text-zinc-500 tabular-nums max-sm:hidden">
                                {formatPrice(row.platformFee)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

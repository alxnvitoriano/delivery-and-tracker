import { useState } from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import type { FeeReport } from '../../types'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { getFeeReport } from '../../services/orders'
import { PLATFORM_FEE, formatPrice } from '../../utils/pricing'
import {
    currentMonth,
    formatDeliveredCount,
    monthLabel,
    shiftMonth,
} from '../../utils/revenue'

const stepClass =
    'bg-app-cream text-app-text-light hover:bg-app-cream-dark rounded-lg p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40'

// Taxas de serviço, só para o ADMIN: o que os clientes de cada loja pagaram à
// plataforma em cada mês. No pagamento online, a taxa cai sozinha na conta da
// plataforma; no pagamento na entrega, a loja recebe a taxa junto, e o acerto é
// combinado fora do app.
export default function AdminFees() {
    const [month, setMonth] = useState(currentMonth)
    const { data, error, reload } = useRemoteData(
        `platform-fees:${month}`,
        (signal) => getFeeReport(month, signal)
    )

    return (
        <section
            aria-labelledby="fees-title"
            className="border-app-border rounded-2xl border bg-white"
        >
            <div className="border-app-border flex flex-wrap items-center justify-between gap-4 border-b px-6 py-5">
                <div>
                    <h1
                        id="fees-title"
                        className="text-lg font-semibold text-zinc-900"
                    >
                        Taxas das lojas
                    </h1>
                    <p className="text-app-text-light text-sm">
                        {formatPrice(PLATFORM_FEE)} pagos pelo cliente em cada
                        pedido entregue
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        aria-label="Mês anterior"
                        onClick={() => setMonth(shiftMonth(month, -1))}
                        className={stepClass}
                    >
                        <ChevronLeftIcon className="size-4" />
                    </button>
                    <p
                        aria-live="polite"
                        className="min-w-36 text-center text-sm font-medium text-zinc-900"
                    >
                        {monthLabel(month)}
                    </p>
                    <button
                        type="button"
                        aria-label="Próximo mês"
                        onClick={() => setMonth(shiftMonth(month, 1))}
                        disabled={month >= currentMonth()}
                        className={stepClass}
                    >
                        <ChevronRightIcon className="size-4" />
                    </button>
                </div>
            </div>
            {error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar as taxas"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !data ? (
                <Loading />
            ) : (
                <Report report={data} />
            )}
        </section>
    )
}

// o que a loja recebeu na entrega e ainda precisa repassar; em centavos, porque
// 2.97 - 1.98 não dá 0.99 exato
const toCollect = (fees: { platformFee: number; onlineFee: number }) =>
    (Math.round(fees.platformFee * 100) - Math.round(fees.onlineFee * 100)) /
    100

function Report({ report }: { report: FeeReport }) {
    if (report.stores.length === 0)
        return (
            <p className="px-6 py-12 text-center text-sm text-zinc-500">
                Nenhum pedido entregue neste mês.
            </p>
        )
    return (
        <>
            <div className="px-6 pt-6">
                <p className="text-app-text-light text-sm">Sua parte no mês</p>
                <p className="text-3xl font-semibold text-zinc-900">
                    {formatPrice(report.platformFee)}
                </p>
                <p className="text-app-text-light text-sm">
                    {formatDeliveredCount(report.orders)}
                </p>
                <dl className="mt-4 grid max-w-md grid-cols-2 gap-4 text-sm">
                    <div>
                        <dt className="text-app-text-light">
                            Já no seu Mercado Pago
                        </dt>
                        <dd className="font-semibold text-zinc-900">
                            {formatPrice(report.onlineFee)}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-app-text-light">
                            A receber das lojas
                        </dt>
                        <dd className="font-semibold text-zinc-900">
                            {formatPrice(toCollect(report))}
                        </dd>
                    </div>
                </dl>
            </div>
            <ul className="divide-app-border mt-4 divide-y">
                {report.stores.map((store) => (
                    <li
                        key={store.id}
                        className="flex items-center justify-between gap-4 px-6 py-4"
                    >
                        <div className="min-w-0">
                            <p className="truncate font-medium text-zinc-900">
                                {store.name}
                            </p>
                            <p className="text-app-text-light text-sm">
                                {formatDeliveredCount(store.orders)} ·{' '}
                                {formatPrice(store.total)} em vendas
                            </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                            <p className="font-semibold text-zinc-900">
                                {formatPrice(store.platformFee)}
                            </p>
                            <p className="text-app-text-light text-sm">
                                {formatPrice(toCollect(store))} a receber
                            </p>
                        </div>
                    </li>
                ))}
            </ul>
        </>
    )
}

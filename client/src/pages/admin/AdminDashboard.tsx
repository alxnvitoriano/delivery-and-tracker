import { Link } from 'react-router-dom'
import {
    ClockIcon,
    PackageIcon,
    ShoppingBagIcon,
    TruckIcon,
    type LucideIcon,
} from 'lucide-react'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import RevenueCard from '../../components/Admin/RevenueCard'
import { OrderCustomer, OrderTotal } from '../../components/Admin/OrderParts'
import OrderStatusBadge from '../../components/OrderStatusBadge'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { listOrders } from '../../services/orders'
import { listProducts } from '../../services/products'
import { countUsers } from '../../services/users'
import { formatDate, formatOrderId } from '../../utils/orders'

const RECENT_ORDERS = 5

// Números da loja aberta no painel. Nas contagens, limit 1: só o total importa.
const loadDashboard = async (storeId: string, signal: AbortSignal) => {
    const [orders, pending, partners, products, unavailable] =
        await Promise.all([
            listOrders({ storeId, limit: RECENT_ORDERS }, signal),
            listOrders({ storeId, status: 'PENDING', limit: 1 }, signal),
            countUsers('ENTREGADOR', storeId, signal),
            listProducts({ storeId, includeHidden: true, limit: 1 }, signal),
            listProducts(
                { storeId, includeHidden: true, available: false, limit: 1 },
                signal
            ),
        ])
    return {
        totalOrders: orders.total,
        recentOrders: orders.items,
        pendingOrders: pending.total,
        partners,
        products: products.total,
        unavailable: unavailable.total,
    }
}

interface Card {
    label: string
    value: number
    hint?: string
    to?: string
    icon: LucideIcon
}

export default function AdminDashboard() {
    const { base, storeId } = usePanelStore()
    const { data, error, reload } = useRemoteData(
        `panel-dashboard:${storeId}`,
        (signal) => loadDashboard(storeId, signal)
    )

    if (error) {
        return (
            <LoadError
                title="Não foi possível carregar o painel"
                message={errorMessage(error)}
                onRetry={reload}
            />
        )
    }
    if (!data) return <Loading />

    const cards: Card[] = [
        {
            label: 'Pedidos',
            value: data.totalOrders,
            to: `${base}/orders`,
            icon: ShoppingBagIcon,
        },
        {
            label: 'Aguardando confirmação',
            value: data.pendingOrders,
            to: `${base}/orders?status=PENDING`,
            icon: ClockIcon,
        },
        {
            label: 'Entregadores',
            value: data.partners,
            to: `${base}/delivery-partners`,
            icon: TruckIcon,
        },
        {
            label: 'Produtos',
            value: data.products,
            hint:
                data.unavailable > 0
                    ? `${data.unavailable} em falta`
                    : 'Todos disponíveis',
            to: `${base}/products`,
            icon: PackageIcon,
        },
    ]

    return (
        <div className="space-y-6">
            {/* NÚMEROS */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {cards.map((card) => {
                    const body = (
                        <>
                            <div>
                                <p className="text-2xl font-semibold text-zinc-900">
                                    {card.value}
                                </p>
                                <p className="text-app-text-light text-sm">
                                    {card.label}
                                </p>
                                {card.hint && (
                                    <p className="mt-1 text-xs text-zinc-400">
                                        {card.hint}
                                    </p>
                                )}
                            </div>
                            <div className="flex-center size-10 shrink-0 rounded-xl bg-orange-50 text-orange-600">
                                <card.icon className="size-5" />
                            </div>
                        </>
                    )
                    const className =
                        'border-app-border flex justify-between gap-3 rounded-2xl border bg-white p-5'
                    return card.to ? (
                        <Link
                            key={card.label}
                            to={card.to}
                            className={`${className} hover:border-app-green-lighter transition-colors`}
                        >
                            {body}
                        </Link>
                    ) : (
                        <div
                            key={card.label}
                            className={className}
                        >
                            {body}
                        </div>
                    )
                })}
            </div>

            <RevenueCard storeId={storeId} />

            {/* PEDIDOS RECENTES */}
            <div className="border-app-border overflow-hidden rounded-2xl border bg-white">
                <div className="border-app-border flex items-center justify-between border-b px-6 py-5">
                    <h2 className="text-lg font-semibold text-zinc-900">
                        Pedidos recentes
                    </h2>
                    <Link
                        to={`${base}/orders`}
                        className="text-app-orange hover:text-app-orange-dark text-sm font-medium transition-colors"
                    >
                        Ver todos →
                    </Link>
                </div>
                {data.recentOrders.length === 0 ? (
                    <p className="px-6 py-8 text-center text-sm text-zinc-500">
                        Nenhum pedido ainda.
                    </p>
                ) : (
                    <>
                        {/* celular e tablet: um cartão por pedido */}
                        <ul className="divide-app-border divide-y xl:hidden">
                            {data.recentOrders.map((order) => (
                                <li
                                    key={order.id}
                                    className="space-y-3 px-4 py-4 sm:px-6"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <p className="font-mono text-xs text-zinc-500">
                                                {formatOrderId(order.id)}
                                            </p>
                                            <p className="text-xs text-zinc-500">
                                                {formatDate(order.createdAt)}
                                            </p>
                                        </div>
                                        <OrderStatusBadge
                                            status={order.status}
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 text-sm">
                                        <OrderCustomer order={order} />
                                        <div className="text-right">
                                            <OrderTotal order={order} />
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ul>

                        {/* telas largas: tabela */}
                        <div className="overflow-x-auto max-xl:hidden">
                            <table className="w-full text-left text-sm whitespace-nowrap">
                                <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                                    <tr>
                                        <th className="px-6 py-3">Pedido</th>
                                        <th className="px-6 py-3">Cliente</th>
                                        <th className="px-6 py-3">Total</th>
                                        <th className="px-6 py-3">Etapa</th>
                                        <th className="px-6 py-3">Data</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-app-border divide-y">
                                    {data.recentOrders.map((order) => (
                                        <tr
                                            key={order.id}
                                            className="transition-colors hover:bg-zinc-50/50"
                                        >
                                            <td className="px-6 py-4 font-mono text-xs text-zinc-500">
                                                {formatOrderId(order.id)}
                                            </td>
                                            <td className="px-6 py-4">
                                                <OrderCustomer order={order} />
                                            </td>
                                            <td className="px-6 py-4">
                                                <OrderTotal order={order} />
                                            </td>
                                            <td className="px-6 py-4">
                                                <OrderStatusBadge
                                                    status={order.status}
                                                />
                                            </td>
                                            <td className="px-6 py-4 text-zinc-500">
                                                {formatDate(order.createdAt)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        </div>
    )
}

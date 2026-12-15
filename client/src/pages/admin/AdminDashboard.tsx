import { Link } from 'react-router-dom'
import {
    ClockIcon,
    PackageIcon,
    ShoppingBagIcon,
    UsersIcon,
    type LucideIcon,
} from 'lucide-react'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import OrderStatusBadge from '../../components/OrderStatusBadge'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { listOrders } from '../../services/orders'
import { listProducts } from '../../services/products'
import { countUsers } from '../../services/users'
import { countUnits, formatDate, formatOrderId } from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'

const RECENT_ORDERS = 5

// Números do painel. Nas contagens, limit 1: só o total importa.
const loadDashboard = async (signal: AbortSignal) => {
    const [orders, pending, customers, products, outOfStock] =
        await Promise.all([
            listOrders({ limit: RECENT_ORDERS }, signal),
            listOrders({ status: 'PENDING', limit: 1 }, signal),
            countUsers('CLIENTE', signal),
            listProducts({ includeHidden: true, limit: 1 }, signal),
            listProducts(
                { includeHidden: true, inStock: false, limit: 1 },
                signal
            ),
        ])
    return {
        totalOrders: orders.total,
        recentOrders: orders.items,
        pendingOrders: pending.total,
        customers,
        products: products.total,
        outOfStock: outOfStock.total,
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
    const { data, error, reload } = useRemoteData(
        'admin-dashboard',
        loadDashboard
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
            to: '/admin/orders',
            icon: ShoppingBagIcon,
        },
        {
            label: 'Aguardando confirmação',
            value: data.pendingOrders,
            to: '/admin/orders?status=PENDING',
            icon: ClockIcon,
        },
        { label: 'Clientes', value: data.customers, icon: UsersIcon },
        {
            label: 'Produtos',
            value: data.products,
            hint:
                data.outOfStock > 0
                    ? `${data.outOfStock} sem estoque`
                    : 'Todos com estoque',
            to: '/admin/products',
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

            {/* PEDIDOS RECENTES */}
            <div className="border-app-border overflow-hidden rounded-2xl border bg-white">
                <div className="border-app-border flex items-center justify-between border-b px-6 py-5">
                    <h2 className="text-lg font-semibold text-zinc-900">
                        Pedidos recentes
                    </h2>
                    <Link
                        to="/admin/orders"
                        className="text-app-orange hover:text-app-orange-dark text-sm font-medium transition-colors"
                    >
                        Ver todos →
                    </Link>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                        <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                            <tr>
                                <th className="px-6 py-3">Pedido</th>
                                <th className="px-6 py-3">Cliente</th>
                                <th className="px-6 py-3">Itens</th>
                                <th className="px-6 py-3">Total</th>
                                <th className="px-6 py-3">Etapa</th>
                                <th className="px-6 py-3">Data</th>
                            </tr>
                        </thead>
                        <tbody className="divide-app-border divide-y">
                            {data.recentOrders.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={6}
                                        className="px-6 py-8 text-center text-zinc-500"
                                    >
                                        Nenhum pedido ainda.
                                    </td>
                                </tr>
                            ) : (
                                data.recentOrders.map((order) => {
                                    const units = countUnits(order)
                                    return (
                                        <tr
                                            key={order.id}
                                            className="transition-colors hover:bg-zinc-50/50"
                                        >
                                            <td className="px-6 py-4 font-mono text-xs text-zinc-500">
                                                {formatOrderId(order.id)}
                                            </td>
                                            <td className="px-6 py-4">
                                                <p className="font-medium text-zinc-900">
                                                    {order.customer.name}
                                                </p>
                                                <p className="text-xs text-zinc-500">
                                                    {order.customer.phone ||
                                                        order.customer.email}
                                                </p>
                                            </td>
                                            <td className="px-6 py-4 text-zinc-600">
                                                {units}{' '}
                                                {units === 1 ? 'item' : 'itens'}
                                            </td>
                                            <td className="px-6 py-4 font-medium">
                                                {formatPrice(order.total)}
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
                                    )
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}

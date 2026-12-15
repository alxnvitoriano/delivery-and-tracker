import { Link } from 'react-router-dom'
import {
    AlertTriangleIcon,
    PackageIcon,
    ShoppingBagIcon,
    UsersIcon,
} from 'lucide-react'
import Loading from '../../components/Loading'
import {
    getAdminStats,
    useSimulatedLoading,
} from '../../components/Admin/adminData'
import { formatPrice } from '../../utils/pricing'
import { formatOrderId, getCustomer, getStatusColor } from '../../utils/orders'
import { useRemoteData } from '../../hooks/useRemoteData'
import { listProducts } from '../../services/products'

// Contagens reais do catálogo, ocultos incluídos (limit 1: só o total importa).
// Pedidos e clientes ainda vêm dos dados de exemplo.
const loadProductCounts = async (signal: AbortSignal) => {
    const [all, outOfStock] = await Promise.all([
        listProducts({ includeHidden: true, limit: 1 }, signal),
        listProducts({ includeHidden: true, inStock: false, limit: 1 }, signal),
    ])
    return { total: all.total, outOfStock: outOfStock.total }
}

export default function AdminDashboard() {
    const loading = useSimulatedLoading()
    const stats = getAdminStats()
    // se a API falhar, os cartões mostram "—" e o resto do painel segue
    const { data: productCounts } = useRemoteData(
        'admin-product-counts',
        loadProductCounts
    )

    if (loading) return <Loading />

    const cards = [
        { label: 'Pedidos', value: stats.totalOrders, icon: ShoppingBagIcon },
        { label: 'Clientes', value: stats.totalUsers, icon: UsersIcon },
        {
            label: 'Produtos',
            value: productCounts?.total ?? '—',
            icon: PackageIcon,
        },
        {
            label: 'Sem estoque',
            value: productCounts?.outOfStock ?? '—',
            icon: AlertTriangleIcon,
        },
    ]

    return (
        <div className="space-y-6">
            {/* STAT CARDS */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {cards.map((card) => (
                    <div
                        key={card.label}
                        className="border-app-border flex justify-between gap-3 rounded-2xl border bg-white p-5"
                    >
                        <div>
                            <p className="text-2xl font-semibold text-zinc-900">
                                {card.value}
                            </p>
                            <p className="text-app-text-light text-sm">
                                {card.label}
                            </p>
                        </div>
                        <div className="flex-center size-10 shrink-0 rounded-xl bg-orange-50 text-orange-600">
                            <card.icon className="size-5" />
                        </div>
                    </div>
                ))}
            </div>

            {/* RECENT ORDERS */}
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
                                <th className="px-6 py-3">Status</th>
                                <th className="px-6 py-3">Data</th>
                            </tr>
                        </thead>
                        <tbody className="divide-app-border divide-y">
                            {stats.recentOrders.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={6}
                                        className="px-6 py-8 text-center text-zinc-500"
                                    >
                                        Nenhum pedido ainda.
                                    </td>
                                </tr>
                            ) : (
                                stats.recentOrders.map((order) => {
                                    const customer = getCustomer(order)
                                    const itemCount = order.items.length
                                    return (
                                        <tr
                                            key={order._id}
                                            className="transition-colors hover:bg-zinc-50/50"
                                        >
                                            <td className="px-6 py-4 font-mono text-xs text-zinc-500">
                                                {formatOrderId(order._id)}
                                            </td>
                                            <td className="px-6 py-4">
                                                <p className="font-medium text-zinc-900">
                                                    {customer.name || '—'}
                                                </p>
                                                <p className="text-xs text-zinc-500">
                                                    {customer.email}
                                                </p>
                                            </td>
                                            <td className="px-6 py-4 text-zinc-600">
                                                {itemCount}{' '}
                                                {itemCount === 1
                                                    ? 'item'
                                                    : 'itens'}
                                            </td>
                                            <td className="px-6 py-4 font-medium">
                                                {formatPrice(order.total)}
                                            </td>
                                            <td className="px-6 py-4">
                                                <span
                                                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusColor(order.status)}`}
                                                >
                                                    {order.status}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-zinc-500">
                                                {new Date(
                                                    order.createdAt
                                                ).toLocaleDateString('pt-BR')}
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

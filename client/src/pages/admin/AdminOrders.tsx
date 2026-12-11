import { useState } from 'react'
import toast from 'react-hot-toast'
import { TruckIcon } from 'lucide-react'
import type { Order } from '../../types'
import Loading from '../../components/Loading'
import AdminModal from '../../components/Admin/AdminModal'
import {
    getDeliveryPartners,
    getOrders,
    useSimulatedLoading,
} from '../../components/Admin/adminData'
import { getVehicleLabel } from '../../components/Admin/vehicleOptions'
import { formatPrice } from '../../utils/pricing'
import {
    ASSIGNED_STATUS,
    ORDER_STATUSES,
    formatOrderId,
    getCustomer,
    getStatusColor,
} from '../../utils/orders'

// só entregadores ativos podem receber pedidos
const ACTIVE_PARTNERS = getDeliveryPartners().filter((p) => p.isActive)

export default function AdminOrders() {
    const loading = useSimulatedLoading()
    const [orders, setOrders] = useState<Order[]>(getOrders)
    const [assigningOrderId, setAssigningOrderId] = useState<string | null>(
        null
    )
    const [selectedPartnerId, setSelectedPartnerId] = useState('')

    const updateOrder = (id: string, changes: Partial<Order>) =>
        setOrders((prev) =>
            prev.map((o) => (o._id === id ? { ...o, ...changes } : o))
        )

    const handleStatusChange = (order: Order, status: string) => {
        updateOrder(order._id, { status })
        toast.success(`Pedido ${formatOrderId(order._id)}: ${status}`)
    }

    const openAssignModal = (orderId: string) => {
        setAssigningOrderId(orderId)
        setSelectedPartnerId('')
    }
    const closeAssignModal = () => setAssigningOrderId(null)

    const handleAssign = () => {
        const order = orders.find((o) => o._id === assigningOrderId)
        const partner = ACTIVE_PARTNERS.find((p) => p._id === selectedPartnerId)
        if (!order || !partner) return

        // atribuir avança o pedido até "Atribuido ao entregador", se ainda não passou dessa etapa
        const advances =
            ORDER_STATUSES.indexOf(order.status) <
            ORDER_STATUSES.indexOf(ASSIGNED_STATUS)
        updateOrder(
            order._id,
            advances
                ? { deliveryPartner: partner, status: ASSIGNED_STATUS }
                : { deliveryPartner: partner }
        )
        toast.success(
            `${partner.name} atribuído ao pedido ${formatOrderId(order._id)}`
        )
        closeAssignModal()
    }

    if (loading) return <Loading />

    return (
        <>
            <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
                <div className="border-app-border border-b px-6 py-5">
                    <h1 className="text-xl font-semibold text-zinc-900">
                        Pedidos
                    </h1>
                    <p className="text-app-text-light text-sm">
                        {orders.length}{' '}
                        {orders.length === 1 ? 'pedido' : 'pedidos'}
                    </p>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                        <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                            <tr>
                                <th className="px-6 py-4">Pedido</th>
                                <th className="px-6 py-4">Cliente</th>
                                <th className="px-6 py-4">Total</th>
                                <th className="px-6 py-4">Entregador</th>
                                <th className="px-6 py-4">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-app-border divide-y">
                            {orders.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={5}
                                        className="px-6 py-8 text-center text-zinc-500"
                                    >
                                        Nenhum pedido encontrado.
                                    </td>
                                </tr>
                            ) : (
                                orders.map((order) => {
                                    const customer = getCustomer(order)
                                    // um status fora da lista (dado antigo) continua aparecendo no select
                                    const statusOptions =
                                        ORDER_STATUSES.includes(order.status)
                                            ? ORDER_STATUSES
                                            : [order.status, ...ORDER_STATUSES]
                                    return (
                                        <tr
                                            key={order._id}
                                            className="transition-colors hover:bg-zinc-50/50"
                                        >
                                            <td className="px-6 py-4">
                                                <p className="font-semibold text-zinc-900">
                                                    {formatOrderId(order._id)}
                                                </p>
                                                <p className="text-xs text-zinc-500">
                                                    {new Date(
                                                        order.createdAt
                                                    ).toLocaleString('pt-BR')}
                                                </p>
                                            </td>
                                            <td className="px-6 py-4">
                                                <p className="font-medium text-zinc-900">
                                                    {customer.name ||
                                                        'Cliente desconhecido'}
                                                </p>
                                                <p className="text-xs text-zinc-500">
                                                    {customer.email ||
                                                        'Sem e-mail'}
                                                </p>
                                            </td>
                                            <td className="px-6 py-4 font-medium">
                                                {formatPrice(order.total)}
                                            </td>
                                            <td className="px-6 py-4">
                                                {order.deliveryPartner ? (
                                                    <div className="flex items-center gap-2">
                                                        <div className="flex-center bg-app-green size-6 rounded-full">
                                                            <span className="text-[10px] font-semibold text-white">
                                                                {order.deliveryPartner.name.charAt(
                                                                    0
                                                                )}
                                                            </span>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs font-medium text-zinc-900">
                                                                {
                                                                    order
                                                                        .deliveryPartner
                                                                        .name
                                                                }
                                                            </p>
                                                            <p className="text-[10px] text-zinc-500">
                                                                {
                                                                    order
                                                                        .deliveryPartner
                                                                        .phone
                                                                }
                                                            </p>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            openAssignModal(
                                                                order._id
                                                            )
                                                        }
                                                        className="flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100"
                                                    >
                                                        <TruckIcon className="size-3" />{' '}
                                                        Atribuir
                                                    </button>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">
                                                <select
                                                    aria-label={`Status do pedido ${formatOrderId(order._id)}`}
                                                    value={order.status}
                                                    onChange={(e) =>
                                                        handleStatusChange(
                                                            order,
                                                            e.target.value
                                                        )
                                                    }
                                                    className={`cursor-pointer rounded-lg border-r-8 border-transparent px-3 py-1.5 text-xs leading-tight font-semibold outline-none ${getStatusColor(order.status)}`}
                                                >
                                                    {statusOptions.map((s) => (
                                                        <option
                                                            key={s}
                                                            value={s}
                                                        >
                                                            {s}
                                                        </option>
                                                    ))}
                                                </select>
                                            </td>
                                        </tr>
                                    )
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {assigningOrderId && (
                <AdminModal
                    title="Atribuir entregador"
                    onClose={closeAssignModal}
                >
                    {ACTIVE_PARTNERS.length === 0 ? (
                        <p className="mb-4 text-sm text-zinc-500">
                            Nenhum entregador ativo. Cadastre ou ative um
                            entregador primeiro.
                        </p>
                    ) : (
                        <div className="mb-5 max-h-60 space-y-2 overflow-y-auto">
                            {ACTIVE_PARTNERS.map((p) => (
                                <label
                                    key={p._id}
                                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors ${selectedPartnerId === p._id ? 'border-app-green bg-app-green/5' : 'border-app-border hover:bg-app-cream'}`}
                                >
                                    <input
                                        type="radio"
                                        name="partner"
                                        value={p._id}
                                        checked={selectedPartnerId === p._id}
                                        onChange={() =>
                                            setSelectedPartnerId(p._id)
                                        }
                                        className="text-app-green"
                                    />
                                    <div className="flex-center bg-app-green size-8 rounded-full">
                                        <span className="text-xs font-semibold text-white">
                                            {p.name.charAt(0)}
                                        </span>
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-zinc-900">
                                            {p.name}
                                        </p>
                                        <p className="text-xs text-zinc-500">
                                            {getVehicleLabel(p.vehicleType)} •{' '}
                                            {p.phone}
                                        </p>
                                    </div>
                                </label>
                            ))}
                        </div>
                    )}
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={closeAssignModal}
                            className="flex-1 rounded-xl bg-zinc-100 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-200"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={handleAssign}
                            disabled={!selectedPartnerId}
                            className="bg-app-green hover:bg-app-green-light flex-1 rounded-xl py-2.5 text-sm font-medium text-white transition-colors disabled:opacity-50"
                        >
                            Atribuir
                        </button>
                    </div>
                </AdminModal>
            )}
        </>
    )
}

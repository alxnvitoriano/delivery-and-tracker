import { useEffect, useEffectEvent, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
    ArrowLeftRightIcon,
    CheckIcon,
    EyeIcon,
    RotateCwIcon,
    TruckIcon,
    XIcon,
} from 'lucide-react'
import type { Order, OrderStatus } from '../../types'
import AssignPartnerModal from '../../components/Admin/AssignPartnerModal'
import OrderDetailsModal from '../../components/Admin/OrderDetailsModal'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import OrderStatusBadge from '../../components/OrderStatusBadge'
import Pagination from '../../components/Pagination'
import ReasonModal from '../../components/ReasonModal'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { cancelOrder, confirmOrder, listOrders } from '../../services/orders'
import {
    ORDER_STATUSES,
    countUnits,
    formatDateTime,
    formatOrderId,
    getStatusLabel,
    isFinalStatus,
} from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'

const PAGE_SIZE = 20
// novos pedidos aparecem sozinhos enquanto a aba está aberta
const REFRESH_MS = 30_000

type Dialog = { kind: 'details' | 'assign' | 'cancel'; order: Order } | null

const parseStatus = (value: string | null) =>
    ORDER_STATUSES.find((status) => status === value)

const actionClass =
    'flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50'

export default function AdminOrders() {
    const [searchParams, setSearchParams] = useSearchParams()
    const status = parseStatus(searchParams.get('status'))
    const page = Math.max(1, Number(searchParams.get('page')) || 1)

    const { data, error, reload, lastData, mutate } = useRemoteData(
        `admin-orders|${status ?? ''}|${page}`,
        (signal) => listOrders({ status, page, limit: PAGE_SIZE }, signal)
    )
    const shown = data ?? lastData
    const [dialog, setDialog] = useState<Dialog>(null)
    const [busyId, setBusyId] = useState<string | null>(null)

    const refresh = useEffectEvent(() => {
        if (document.visibilityState === 'visible' && !dialog && !busyId)
            reload()
    })
    useEffect(() => {
        const timer = setInterval(refresh, REFRESH_MS)
        return () => clearInterval(timer)
    }, [])

    const replaceOrder = (updated: Order) =>
        mutate((prev) => ({
            ...prev,
            items: prev.items.map((order) =>
                order.id === updated.id ? updated : order
            ),
        }))

    const setFilter = (next?: OrderStatus) =>
        setSearchParams(next ? { status: next } : {})

    const goToPage = (next: number) => {
        const params = new URLSearchParams(searchParams)
        if (next > 1) params.set('page', String(next))
        else params.delete('page')
        setSearchParams(params)
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    const handleConfirm = async (order: Order) => {
        setBusyId(order.id)
        try {
            replaceOrder(await confirmOrder(order.id))
            toast.success(`Pedido ${formatOrderId(order.id)} confirmado`)
        } catch (err) {
            toast.error(errorMessage(err))
            reload()
        } finally {
            setBusyId(null)
        }
    }

    const handleCancel = async (order: Order, reason: string) => {
        let cancelled: Order
        try {
            cancelled = await cancelOrder(order.id, reason)
        } catch (err) {
            // o pedido pode ter andado: a lista mostra a etapa atual
            reload()
            throw err
        }
        replaceOrder(cancelled)
        setDialog(null)
        toast.success(`Pedido ${formatOrderId(order.id)} cancelado`)
    }

    const handleAssigned = (updated: Order) => {
        replaceOrder(updated)
        setDialog(null)
    }

    return (
        <>
            <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
                <div className="border-app-border space-y-4 border-b px-6 py-5">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h1 className="text-xl font-semibold text-zinc-900">
                                Pedidos
                            </h1>
                            <p className="text-app-text-light text-sm">
                                {shown
                                    ? `${shown.total} ${shown.total === 1 ? 'pedido' : 'pedidos'}`
                                    : 'Carregando...'}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={reload}
                            aria-label="Atualizar lista"
                            title="Atualizar lista"
                            className="hover:bg-app-cream rounded-xl p-2 text-zinc-500 transition-colors"
                        >
                            <RotateCwIcon
                                className={`size-4 ${data ? '' : 'animate-spin'}`}
                            />
                        </button>
                    </div>
                    <div
                        role="group"
                        aria-label="Filtrar por etapa"
                        className="flex flex-wrap gap-2"
                    >
                        {[undefined, ...ORDER_STATUSES].map((value) => {
                            const active = value === status
                            return (
                                <button
                                    key={value ?? 'all'}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setFilter(value)}
                                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                                        active
                                            ? 'bg-app-green text-white'
                                            : 'bg-app-cream text-zinc-600 hover:bg-zinc-200'
                                    }`}
                                >
                                    {value ? getStatusLabel(value) : 'Todos'}
                                </button>
                            )
                        })}
                    </div>
                </div>

                {error ? (
                    <LoadError
                        title="Não foi possível carregar os pedidos"
                        message={errorMessage(error)}
                        onRetry={reload}
                    />
                ) : !shown ? (
                    <Loading />
                ) : (
                    <div className="overflow-x-auto">
                        <table
                            aria-busy={!data}
                            className={`w-full text-left text-sm whitespace-nowrap transition-opacity ${data ? '' : 'opacity-60'}`}
                        >
                            <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                                <tr>
                                    <th className="px-6 py-4">Pedido</th>
                                    <th className="px-6 py-4">Cliente</th>
                                    <th className="px-6 py-4">Total</th>
                                    <th className="px-6 py-4">Entregador</th>
                                    <th className="px-6 py-4">Etapa</th>
                                    <th className="px-6 py-4">
                                        <span className="sr-only">Ações</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-app-border divide-y">
                                {shown.items.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={6}
                                            className="px-6 py-8 text-center text-zinc-500"
                                        >
                                            {status
                                                ? `Nenhum pedido em "${getStatusLabel(status)}".`
                                                : 'Nenhum pedido ainda.'}
                                        </td>
                                    </tr>
                                ) : (
                                    shown.items.map((order) => {
                                        const busy =
                                            busyId === order.id || !data
                                        const label = formatOrderId(order.id)
                                        const units = countUnits(order)
                                        return (
                                            <tr
                                                key={order.id}
                                                className="transition-colors hover:bg-zinc-50/50"
                                            >
                                                <td className="px-6 py-4">
                                                    <p className="font-semibold text-zinc-900">
                                                        {label}
                                                    </p>
                                                    <p className="text-xs text-zinc-500">
                                                        {formatDateTime(
                                                            order.createdAt
                                                        )}
                                                    </p>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <p className="font-medium text-zinc-900">
                                                        {order.customer.name}
                                                    </p>
                                                    <p className="text-xs text-zinc-500">
                                                        {order.customer.phone ||
                                                            order.customer
                                                                .email ||
                                                            'Sem contato'}
                                                    </p>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <p className="font-medium">
                                                        {formatPrice(
                                                            order.total
                                                        )}
                                                    </p>
                                                    <p className="text-xs text-zinc-500">
                                                        {units}{' '}
                                                        {units === 1
                                                            ? 'item'
                                                            : 'itens'}
                                                    </p>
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
                                                        <span className="text-xs text-zinc-400">
                                                            Sem entregador
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-6 py-4">
                                                    <OrderStatusBadge
                                                        status={order.status}
                                                    />
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        {order.status ===
                                                            'PENDING' && (
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                onClick={() =>
                                                                    handleConfirm(
                                                                        order
                                                                    )
                                                                }
                                                                className={`${actionClass} bg-green-50 text-green-700 hover:bg-green-100`}
                                                            >
                                                                <CheckIcon className="size-3" />
                                                                {busyId ===
                                                                order.id
                                                                    ? 'Confirmando...'
                                                                    : 'Confirmar'}
                                                            </button>
                                                        )}
                                                        {(order.status ===
                                                            'CONFIRMED' ||
                                                            order.status ===
                                                                'ASSIGNED') && (
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                onClick={() =>
                                                                    setDialog({
                                                                        kind: 'assign',
                                                                        order,
                                                                    })
                                                                }
                                                                className={`${actionClass} bg-indigo-50 text-indigo-700 hover:bg-indigo-100`}
                                                            >
                                                                {order.status ===
                                                                'ASSIGNED' ? (
                                                                    <>
                                                                        <ArrowLeftRightIcon className="size-3" />
                                                                        Trocar
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <TruckIcon className="size-3" />
                                                                        Atribuir
                                                                    </>
                                                                )}
                                                            </button>
                                                        )}
                                                        {!isFinalStatus(
                                                            order.status
                                                        ) && (
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                onClick={() =>
                                                                    setDialog({
                                                                        kind: 'cancel',
                                                                        order,
                                                                    })
                                                                }
                                                                aria-label={`Cancelar pedido ${label}`}
                                                                title="Cancelar pedido"
                                                                className={`${actionClass} bg-red-50 text-red-700 hover:bg-red-100`}
                                                            >
                                                                <XIcon className="size-3" />
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setDialog({
                                                                    kind: 'details',
                                                                    order,
                                                                })
                                                            }
                                                            aria-label={`Ver detalhes do pedido ${label}`}
                                                            title="Ver detalhes"
                                                            className={`${actionClass} bg-zinc-100 text-zinc-600 hover:bg-zinc-200`}
                                                        >
                                                            <EyeIcon className="size-3" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {shown && (
                <Pagination
                    page={page}
                    totalPages={Math.ceil(shown.total / PAGE_SIZE)}
                    onChange={goToPage}
                    className="mt-6"
                />
            )}

            {dialog?.kind === 'details' && (
                <OrderDetailsModal
                    order={dialog.order}
                    onClose={() => setDialog(null)}
                />
            )}
            {dialog?.kind === 'assign' && (
                <AssignPartnerModal
                    order={dialog.order}
                    onClose={() => setDialog(null)}
                    onAssigned={handleAssigned}
                />
            )}
            {dialog?.kind === 'cancel' && (
                <ReasonModal
                    title={`Cancelar pedido ${formatOrderId(dialog.order.id)}`}
                    description="O cliente vê o motivo no acompanhamento do pedido, e os itens voltam ao estoque."
                    confirmLabel="Cancelar pedido"
                    busyLabel="Cancelando..."
                    onConfirm={(reason) => handleCancel(dialog.order, reason)}
                    onClose={() => setDialog(null)}
                />
            )}
        </>
    )
}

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
import {
    OrderCustomer,
    OrderPartner,
    OrderTotal,
} from '../../components/Admin/OrderParts'
import OrderDetailsModal from '../../components/Admin/OrderDetailsModal'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import OrderStatusBadge from '../../components/OrderStatusBadge'
import Pagination from '../../components/Pagination'
import ReasonModal from '../../components/ReasonModal'
import { useRemoteData } from '../../hooks/useRemoteData'
import { usePanelStore } from '../../context/usePanelStore'
import { notifyOrdersChanged } from '../../hooks/useNewOrderAlert'
import { errorMessage } from '../../services/api'
import { cancelOrder, confirmOrder, listOrders } from '../../services/orders'
import {
    ORDER_STATUSES,
    formatDateTime,
    formatOrderId,
    getStatusLabel,
    isFinalStatus,
} from '../../utils/orders'

const PAGE_SIZE = 20
// novos pedidos aparecem sozinhos enquanto a aba está aberta
const REFRESH_MS = 30_000

type DialogKind = 'details' | 'assign' | 'cancel'
type Dialog = { kind: DialogKind; order: Order } | null

const parseStatus = (value: string | null) =>
    ORDER_STATUSES.find((status) => status === value)

const actionClass =
    'flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50'

interface OrderActionsProps {
    order: Order
    disabled: boolean
    confirming: boolean
    onConfirm: () => void
    onOpen: (kind: DialogKind) => void
}

function OrderActions({
    order,
    disabled,
    confirming,
    onConfirm,
    onOpen,
}: OrderActionsProps) {
    const label = formatOrderId(order.id)
    return (
        <div className="flex items-center justify-end gap-1.5">
            {order.status === 'PENDING' && (
                <button
                    type="button"
                    disabled={disabled}
                    onClick={onConfirm}
                    className={`${actionClass} bg-green-50 text-green-700 hover:bg-green-100`}
                >
                    <CheckIcon className="size-3" />
                    {confirming ? 'Confirmando...' : 'Confirmar'}
                </button>
            )}
            {(order.status === 'CONFIRMED' || order.status === 'ASSIGNED') && (
                <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onOpen('assign')}
                    className={`${actionClass} bg-indigo-50 text-indigo-700 hover:bg-indigo-100`}
                >
                    {order.status === 'ASSIGNED' ? (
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
            {!isFinalStatus(order.status) && (
                <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onOpen('cancel')}
                    aria-label={`Cancelar pedido ${label}`}
                    title="Cancelar pedido"
                    className={`${actionClass} bg-red-50 text-red-700 hover:bg-red-100`}
                >
                    <XIcon className="size-3" />
                </button>
            )}
            <button
                type="button"
                onClick={() => onOpen('details')}
                aria-label={`Ver detalhes do pedido ${label}`}
                title="Ver detalhes"
                className={`${actionClass} bg-zinc-100 text-zinc-600 hover:bg-zinc-200`}
            >
                <EyeIcon className="size-3" />
            </button>
        </div>
    )
}

export default function AdminOrders() {
    const [searchParams, setSearchParams] = useSearchParams()
    const status = parseStatus(searchParams.get('status'))
    const page = Math.max(1, Number(searchParams.get('page')) || 1)

    const { storeId } = usePanelStore()
    const { data, error, reload, lastData, mutate } = useRemoteData(
        `panel-orders|${storeId}|${status ?? ''}|${page}`,
        (signal) =>
            listOrders({ storeId, status, page, limit: PAGE_SIZE }, signal)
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

    const replaceOrder = (updated: Order) => {
        // o contador do menu "Pedidos" confere de novo na hora
        notifyOrdersChanged()
        mutate((prev) => ({
            ...prev,
            items: prev.items.map((order) =>
                order.id === updated.id ? updated : order
            ),
        }))
    }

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
        if (cancelled.payment?.status === 'REFUND_FAILED')
            toast.error(
                `Pedido ${formatOrderId(order.id)} cancelado, mas o estorno falhou. Abra o pedido para tentar de novo.`
            )
        else toast.success(`Pedido ${formatOrderId(order.id)} cancelado`)
    }

    const handleAssigned = (updated: Order) => {
        replaceOrder(updated)
        setDialog(null)
    }

    const actionsFor = (order: Order) => (
        <OrderActions
            order={order}
            disabled={busyId === order.id || !data}
            confirming={busyId === order.id}
            onConfirm={() => handleConfirm(order)}
            onOpen={(kind) => setDialog({ kind, order })}
        />
    )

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
                ) : shown.items.length === 0 ? (
                    <p className="px-6 py-8 text-center text-sm text-zinc-500">
                        {status
                            ? `Nenhum pedido em "${getStatusLabel(status)}".`
                            : 'Nenhum pedido ainda.'}
                    </p>
                ) : (
                    <div
                        aria-busy={!data}
                        className={`transition-opacity ${data ? '' : 'opacity-60'}`}
                    >
                        {/* celular e tablet: um cartão por pedido */}
                        <ul className="divide-app-border divide-y xl:hidden">
                            {shown.items.map((order) => (
                                <li
                                    key={order.id}
                                    className="space-y-3 px-4 py-4 sm:px-6"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <p className="font-semibold text-zinc-900">
                                                {formatOrderId(order.id)}
                                            </p>
                                            <p className="text-xs text-zinc-500">
                                                {formatDateTime(
                                                    order.createdAt
                                                )}
                                            </p>
                                        </div>
                                        <OrderStatusBadge
                                            status={order.status}
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                                        <OrderCustomer order={order} />
                                        <OrderTotal order={order} />
                                        <div className="col-span-2 sm:col-span-1">
                                            <OrderPartner
                                                partner={order.deliveryPartner}
                                            />
                                        </div>
                                    </div>
                                    {actionsFor(order)}
                                </li>
                            ))}
                        </ul>

                        {/* telas largas: tabela. O painel não passa de ~920 px,
                            então o entregador fica sob a etapa e os nomes
                            longos são cortados (o completo está nos detalhes) */}
                        <div className="overflow-x-auto max-xl:hidden">
                            <table className="w-full text-left text-sm whitespace-nowrap">
                                <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                                    <tr>
                                        <th className="py-4 pr-4 pl-6">
                                            Pedido
                                        </th>
                                        <th className="p-4">Cliente</th>
                                        <th className="p-4">Total</th>
                                        <th className="p-4">
                                            Etapa e entregador
                                        </th>
                                        <th className="py-4 pr-6 pl-4">
                                            <span className="sr-only">
                                                Ações
                                            </span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-app-border divide-y">
                                    {shown.items.map((order) => (
                                        <tr
                                            key={order.id}
                                            className="transition-colors hover:bg-zinc-50/50"
                                        >
                                            <td className="py-4 pr-4 pl-6">
                                                <p className="font-semibold text-zinc-900">
                                                    {formatOrderId(order.id)}
                                                </p>
                                                <p className="text-xs text-zinc-500">
                                                    {formatDateTime(
                                                        order.createdAt
                                                    )}
                                                </p>
                                            </td>
                                            <td className="p-4">
                                                <OrderCustomer order={order} />
                                            </td>
                                            <td className="p-4">
                                                <OrderTotal order={order} />
                                            </td>
                                            <td className="space-y-2 p-4">
                                                <OrderStatusBadge
                                                    status={order.status}
                                                />
                                                {order.deliveryPartner && (
                                                    <OrderPartner
                                                        partner={
                                                            order.deliveryPartner
                                                        }
                                                    />
                                                )}
                                            </td>
                                            <td className="py-4 pr-6 pl-4">
                                                {actionsFor(order)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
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
                    onUpdated={(updated) => {
                        replaceOrder(updated)
                        setDialog({ kind: 'details', order: updated })
                    }}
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
                    description={
                        dialog.order.payment?.status === 'APPROVED'
                            ? 'O cliente vê o motivo no acompanhamento do pedido, os itens voltam ao estoque e o valor pago é estornado.'
                            : 'O cliente vê o motivo no acompanhamento do pedido, e os itens voltam ao estoque.'
                    }
                    confirmLabel="Cancelar pedido"
                    busyLabel="Cancelando..."
                    onConfirm={(reason) => handleCancel(dialog.order, reason)}
                    onClose={() => setDialog(null)}
                />
            )}
        </>
    )
}

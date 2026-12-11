import {
    CheckCircleIcon,
    ClockIcon,
    MapPinIcon,
    PhoneIcon,
    TruckIcon,
    XCircleIcon,
} from 'lucide-react'
import type { Order } from '../../types'
import { statusColors } from '../../assets/assets'
import { PAYMENT_OPTIONS } from '../Checkout/paymentOptions'
import {
    DELIVERY_STATUS,
    isFinished,
    type DeliveryTab,
} from '../../services/delivery'

interface DeliveryOrderCardProps {
    order: Order
    tab: DeliveryTab
    handleUpdateStatus: (orderId: string, status: string) => void
    setOtpModal: (orderId: string) => void
    setCancelModal: (orderId: string) => void
}

// próxima etapa que o entregador pode marcar antes de confirmar a entrega
const NEXT_STEP: Record<string, { status: string; label: string }> = {
    [DELIVERY_STATUS.assigned]: {
        status: DELIVERY_STATUS.packed,
        label: 'Marcar como embalado',
    },
    [DELIVERY_STATUS.packed]: {
        status: DELIVERY_STATUS.outForDelivery,
        label: 'Saí para entrega',
    },
}

const paymentLabel = (method: string) =>
    PAYMENT_OPTIONS.find((option) => option.id === method)?.label ??
    method.toUpperCase()

export default function DeliveryOrderCard({
    order,
    tab,
    handleUpdateStatus,
    setOtpModal,
    setCancelModal,
}: DeliveryOrderCardProps) {
    const currency = import.meta.env.VITE_CURRENCY_SYMBOL || 'R$'

    const user =
        typeof order.user === 'object'
            ? order.user
            : { name: 'Cliente', email: '', phone: '' }

    const nextStep = NEXT_STEP[order.status]
    const itemCount = order.items.length

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white">
            {/* Header */}
            <div className="border-app-border flex items-center justify-between border-b px-5 py-4">
                <div className="flex items-center gap-3">
                    <span className="font-mono text-sm text-zinc-500">
                        #{order._id.slice(-6).toUpperCase()}
                    </span>
                    <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors[order.status] || 'bg-zinc-100 text-zinc-600'}`}
                    >
                        {order.status}
                    </span>
                </div>
                <span className="text-sm font-semibold text-zinc-900">
                    {currency} {order.total.toFixed(2).replace('.', ',')}
                </span>
            </div>

            {/* Body */}
            <div className="space-y-3 px-5 py-4">
                {/* Customer */}
                <div className="flex items-center gap-2 text-sm">
                    <div className="flex-center bg-app-cream size-8 rounded-full">
                        <span className="text-app-green text-xs font-semibold">
                            {user.name?.charAt(0)}
                        </span>
                    </div>
                    <div>
                        <p className="font-medium text-zinc-900">{user.name}</p>
                        {user.phone && (
                            <p className="flex items-center gap-1 text-xs text-zinc-500">
                                <PhoneIcon className="size-3" /> {user.phone}
                            </p>
                        )}
                    </div>
                </div>

                {/* Address */}
                <div className="flex items-start gap-2 text-sm text-zinc-600">
                    <MapPinIcon className="text-app-green mt-0.5 size-4 shrink-0" />
                    <p>
                        {order.shippingAddress.address},{' '}
                        {order.shippingAddress.city},{' '}
                        {order.shippingAddress.state}{' '}
                        {order.shippingAddress.zip}
                    </p>
                </div>

                {/* Items count */}
                <p className="text-xs text-zinc-500">
                    {itemCount} {itemCount === 1 ? 'item' : 'itens'} •{' '}
                    {paymentLabel(order.paymentMethod)}
                </p>
            </div>

            {/* Actions */}
            {tab === 'active' && !isFinished(order.status) && (
                <div className="border-app-border flex flex-wrap gap-2 border-t px-5 py-3">
                    {nextStep && (
                        <button
                            onClick={() =>
                                handleUpdateStatus(order._id, nextStep.status)
                            }
                            className="flex items-center gap-1.5 rounded-xl bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-100"
                        >
                            <TruckIcon className="h-3.5 w-3.5" />
                            {nextStep.label}
                        </button>
                    )}
                    {order.status === DELIVERY_STATUS.outForDelivery && (
                        <button
                            onClick={() => setOtpModal(order._id)}
                            className="flex items-center gap-1.5 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium text-green-700 transition-colors hover:bg-green-100"
                        >
                            <CheckCircleIcon className="h-3.5 w-3.5" />{' '}
                            Confirmar entrega
                        </button>
                    )}
                    <button
                        onClick={() => setCancelModal(order._id)}
                        className="flex items-center gap-1.5 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100"
                    >
                        <XCircleIcon className="h-3.5 w-3.5" /> Cancelar
                    </button>
                </div>
            )}

            {tab === 'completed' && (
                <div className="border-app-border border-t px-5 py-3">
                    <p className="flex items-center gap-1 text-xs text-zinc-500">
                        <ClockIcon className="size-3" />
                        {new Date(order.createdAt).toLocaleDateString('pt-BR', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                        })}
                    </p>
                </div>
            )}
        </div>
    )
}

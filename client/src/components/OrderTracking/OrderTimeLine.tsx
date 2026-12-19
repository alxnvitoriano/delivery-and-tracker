import {
    CheckIcon,
    ClockIcon,
    PackageIcon,
    TruckIcon,
    WalletIcon,
    XIcon,
    type LucideIcon,
} from 'lucide-react'
import type { Order, OrderStatus } from '../../types'
import { ORDER_STEPS, formatDateTime, getStatusLabel } from '../../utils/orders'

const STEP_ICONS: Record<OrderStatus, LucideIcon> = {
    AWAITING_PAYMENT: WalletIcon,
    PENDING: ClockIcon,
    CONFIRMED: CheckIcon,
    ASSIGNED: TruckIcon,
    PACKED: PackageIcon,
    OUT_FOR_DELIVERY: TruckIcon,
    DELIVERED: CheckIcon,
    CANCELLED: XIcon,
}

const CANCELLED_BY: Partial<Record<string, string>> = {
    CLIENTE: 'Você cancelou o pedido.',
    ADMIN: 'A loja cancelou o pedido.',
    LOJISTA: 'A loja cancelou o pedido.',
}

// a mudança mais recente para a etapa (um pedido devolvido à loja volta a "Confirmado")
const lastEvent = (order: Order, status: OrderStatus) =>
    order.statusHistory.findLast((event) => event.status === status)

export default function OrderTimeLine({ order }: { order: Order }) {
    const cancelled = order.status === 'CANCELLED'
    // cancelado: valem as etapas cumpridas até o cancelamento
    const reached = cancelled
        ? (order.statusHistory.at(-2)?.status ?? 'PENDING')
        : order.status
    const reachedIdx = ORDER_STEPS.indexOf(reached)
    const steps = cancelled ? ORDER_STEPS.slice(0, reachedIdx + 1) : ORDER_STEPS
    const cancelEvent = cancelled ? lastEvent(order, 'CANCELLED') : undefined

    return (
        <div className="rounded-2xl bg-white p-6">
            <h2 className="text-app-green mb-6 text-lg font-semibold">
                Andamento do pedido
            </h2>
            <ol>
                {steps.map((status, i) => {
                    const Icon = STEP_ICONS[status]
                    const isCompleted = i <= reachedIdx
                    const isCurrent = !cancelled && i === reachedIdx
                    const event = isCompleted
                        ? lastEvent(order, status)
                        : undefined
                    const isLast = i === steps.length - 1 && !cancelled

                    return (
                        <li
                            key={status}
                            aria-current={isCurrent ? 'step' : undefined}
                            className="flex gap-4"
                        >
                            <div className="flex flex-col items-center">
                                <div
                                    className={`flex-center size-9 shrink-0 rounded-full ${isCompleted ? 'bg-app-green text-white' : 'bg-app-cream text-app-text-light'} ${isCurrent ? 'ring-app-green/20 ring-4' : ''}`}
                                >
                                    <Icon className="size-4" />
                                </div>
                                {!isLast && (
                                    <div
                                        className={`h-12 w-0.5 ${i < reachedIdx || cancelled ? 'bg-app-green' : 'bg-app-border'}`}
                                    />
                                )}
                            </div>
                            <div className="pb-6">
                                <p
                                    className={`text-sm font-semibold ${isCompleted ? 'text-app-green' : 'text-app-text-light'}`}
                                >
                                    {getStatusLabel(status)}
                                </p>
                                {event && (
                                    <p className="text-app-text-light mt-0.5 text-xs">
                                        {formatDateTime(event.createdAt)}
                                    </p>
                                )}
                            </div>
                        </li>
                    )
                })}

                {cancelled && (
                    <li
                        aria-current="step"
                        className="flex gap-4"
                    >
                        <div className="flex-center size-9 shrink-0 rounded-full bg-red-100 text-red-700 ring-4 ring-red-50">
                            <XIcon className="size-4" />
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-red-700">
                                {getStatusLabel('CANCELLED')}
                            </p>
                            {cancelEvent && (
                                <>
                                    <p className="text-app-text-light mt-0.5 text-xs">
                                        {formatDateTime(cancelEvent.createdAt)}
                                        {cancelEvent.actorRole &&
                                            CANCELLED_BY[
                                                cancelEvent.actorRole
                                            ] &&
                                            ` · ${CANCELLED_BY[cancelEvent.actorRole]}`}
                                    </p>
                                    {cancelEvent.note && (
                                        <p className="text-app-text mt-1 text-sm">
                                            Motivo: {cancelEvent.note}
                                        </p>
                                    )}
                                </>
                            )}
                        </div>
                    </li>
                )}
            </ol>
        </div>
    )
}

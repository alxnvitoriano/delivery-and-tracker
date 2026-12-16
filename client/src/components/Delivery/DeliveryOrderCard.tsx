import {
    BanknoteIcon,
    CheckCircleIcon,
    ClockIcon,
    MapPinIcon,
    PackageCheckIcon,
    PhoneIcon,
    TruckIcon,
    Undo2Icon,
} from 'lucide-react'
import type { Order } from '../../types'
import { formatZip } from '../../utils/address'
import {
    formatDateTime,
    formatOrderId,
    getPaymentLabel,
    isOnlinePayment,
    isFinalStatus,
} from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'
import OrderStatusBadge from '../OrderStatusBadge'

interface Props {
    order: Order
    // uma ação deste pedido está em andamento
    busy: boolean
    onPack: (order: Order) => void
    onDispatch: (order: Order) => void
    onDeliver: (order: Order) => void
    onRelease: (order: Order) => void
}

const buttonClass =
    'flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50'

// o que o entregador precisa levar para receber o pagamento
const paymentNote = (order: Order) => {
    if (isOnlinePayment(order.paymentMethod))
        return 'Pago online: não cobrar na entrega'
    if (order.paidAt) return `Pago em ${formatDateTime(order.paidAt)}`
    if (order.paymentMethod === 'CARD_ON_DELIVERY') return 'Levar a maquininha'
    if (order.changeFor)
        return `Troco para ${formatPrice(order.changeFor)}: levar ${formatPrice(order.changeFor - order.total)}`
    return 'Sem troco'
}

// no pagamento online, paidAt é a hora do pagamento, não a da entrega
const deliveredAt = (order: Order) =>
    order.statusHistory.findLast((event) => event.status === 'DELIVERED')
        ?.createdAt ?? order.updatedAt

export default function DeliveryOrderCard({
    order,
    busy,
    onPack,
    onDispatch,
    onDeliver,
    onRelease,
}: Props) {
    const { customer, shippingAddress: address } = order
    const active = !isFinalStatus(order.status)
    const cancelNote =
        order.status === 'CANCELLED'
            ? order.statusHistory.findLast((e) => e.status === 'CANCELLED')
                  ?.note
            : undefined

    return (
        <article className="border-app-border overflow-hidden rounded-2xl border bg-white">
            {/* Cabeçalho */}
            <div className="border-app-border flex items-center justify-between gap-3 border-b px-5 py-4">
                <div className="flex items-center gap-3">
                    <h2 className="font-mono text-sm text-zinc-500">
                        Pedido {formatOrderId(order.id)}
                    </h2>
                    <OrderStatusBadge status={order.status} />
                </div>
                <span className="text-sm font-semibold text-zinc-900">
                    {formatPrice(order.total)}
                </span>
            </div>

            <div className="space-y-4 px-5 py-4">
                {/* Cliente */}
                <div className="flex items-center gap-2 text-sm">
                    <div className="flex-center bg-app-cream size-8 shrink-0 rounded-full">
                        <span className="text-app-green text-xs font-semibold">
                            {customer.name.charAt(0)}
                        </span>
                    </div>
                    <div>
                        <p className="font-medium text-zinc-900">
                            {customer.name}
                        </p>
                        {customer.phone && (
                            <a
                                href={`tel:${customer.phone}`}
                                className="hover:text-app-green flex items-center gap-1 text-xs text-zinc-500"
                            >
                                <PhoneIcon className="size-3" />{' '}
                                {customer.phone}
                            </a>
                        )}
                    </div>
                </div>

                {/* Endereço */}
                <div className="flex items-start gap-2 text-sm text-zinc-600">
                    <MapPinIcon className="text-app-green mt-0.5 size-4 shrink-0" />
                    <p>
                        {address.address}
                        <br />
                        {address.city} - {address.state} · CEP{' '}
                        {formatZip(address.zip)}
                    </p>
                </div>

                {/* Itens */}
                <ul className="bg-app-cream/50 space-y-1 rounded-xl px-4 py-3 text-sm">
                    {order.items.map((item, i) => (
                        <li
                            key={i}
                            className="text-zinc-700"
                        >
                            <span className="font-semibold">
                                {item.quantity}x
                            </span>{' '}
                            {item.name}{' '}
                            <span className="text-zinc-400">({item.unit})</span>
                        </li>
                    ))}
                </ul>

                {/* Pagamento */}
                <p className="flex items-center gap-2 text-sm text-zinc-600">
                    <BanknoteIcon className="text-app-green size-4 shrink-0" />
                    <span>
                        <span className="font-medium text-zinc-900">
                            {getPaymentLabel(order.paymentMethod)}
                        </span>{' '}
                        · {paymentNote(order)}
                    </span>
                </p>
            </div>

            {/* Ações */}
            {active ? (
                <div className="border-app-border flex flex-wrap gap-2 border-t px-5 py-3">
                    {order.status === 'ASSIGNED' && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onPack(order)}
                            className={`${buttonClass} bg-blue-50 text-blue-700 hover:bg-blue-100`}
                        >
                            <PackageCheckIcon className="size-3.5" />
                            Marcar como embalado
                        </button>
                    )}
                    {order.status === 'PACKED' && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDispatch(order)}
                            className={`${buttonClass} bg-blue-50 text-blue-700 hover:bg-blue-100`}
                        >
                            <TruckIcon className="size-3.5" />
                            Saí para entrega
                        </button>
                    )}
                    {order.status === 'OUT_FOR_DELIVERY' && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onDeliver(order)}
                            className={`${buttonClass} bg-green-50 text-green-700 hover:bg-green-100`}
                        >
                            <CheckCircleIcon className="size-3.5" />
                            Confirmar entrega
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRelease(order)}
                        className={`${buttonClass} ml-auto bg-zinc-100 text-zinc-600 hover:bg-zinc-200`}
                    >
                        <Undo2Icon className="size-3.5" />
                        Devolver à loja
                    </button>
                </div>
            ) : (
                <div className="border-app-border border-t px-5 py-3">
                    <p className="flex items-center gap-1 text-xs text-zinc-500">
                        <ClockIcon className="size-3 shrink-0" />
                        {order.status === 'DELIVERED'
                            ? `Entregue em ${formatDateTime(deliveredAt(order))}`
                            : `Cancelado em ${formatDateTime(order.updatedAt)}${cancelNote ? ` · ${cancelNote}` : ''}`}
                    </p>
                </div>
            )}
        </article>
    )
}

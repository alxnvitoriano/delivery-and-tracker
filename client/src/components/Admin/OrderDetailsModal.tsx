import type { ReactNode } from 'react'
import type { Order } from '../../types'
import { formatZip } from '../../utils/address'
import {
    formatDateTime,
    formatOrderId,
    getActorLabel,
    getPaymentLabel,
    getStatusLabel,
} from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'
import Modal from '../Modal'
import OrderStatusBadge from '../OrderStatusBadge'

interface Props {
    order: Order
    onClose: () => void
}

const Section = ({
    title,
    children,
}: {
    title: string
    children: ReactNode
}) => (
    <section className="border-app-border border-t pt-4">
        <h3 className="mb-2 text-xs font-semibold text-zinc-500 uppercase">
            {title}
        </h3>
        {children}
    </section>
)

// Tudo de um pedido para a loja: cliente, entrega, pagamento, itens e etapas
export default function OrderDetailsModal({ order, onClose }: Props) {
    const { shippingAddress: address, customer } = order

    return (
        <Modal
            title={`Pedido ${formatOrderId(order.id)}`}
            onClose={onClose}
            size="lg"
        >
            <div className="space-y-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-zinc-500">
                        Feito em {formatDateTime(order.createdAt)}
                    </p>
                    <OrderStatusBadge status={order.status} />
                </div>

                <Section title="Cliente">
                    <p className="font-medium text-zinc-900">{customer.name}</p>
                    <p className="text-zinc-500">
                        {[customer.phone, customer.email]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                </Section>

                <Section title="Entrega">
                    <p className="text-zinc-700">
                        {address.address}
                        <br />
                        {address.city} - {address.state} · CEP{' '}
                        {formatZip(address.zip)}
                    </p>
                    {order.deliveryPartner && (
                        <p className="mt-1 text-zinc-500">
                            Entregador: {order.deliveryPartner.name} ·{' '}
                            {order.deliveryPartner.phone}
                        </p>
                    )}
                </Section>

                <Section title="Pagamento">
                    <p className="text-zinc-700">
                        {getPaymentLabel(order.paymentMethod)}
                        {order.changeFor !== null &&
                            ` · troco para ${formatPrice(order.changeFor)}`}
                    </p>
                    <p className="text-zinc-500">
                        {order.paidAt
                            ? `Pago em ${formatDateTime(order.paidAt)}`
                            : 'Pagamento na entrega'}
                    </p>
                </Section>

                <Section title="Itens">
                    <ul className="space-y-1">
                        {order.items.map((item, i) => (
                            <li
                                key={i}
                                className="flex justify-between gap-3"
                            >
                                <span className="text-zinc-700">
                                    {item.quantity}x {item.name}{' '}
                                    <span className="text-zinc-400">
                                        ({item.unit})
                                    </span>
                                </span>
                                <span className="shrink-0 font-medium">
                                    {formatPrice(item.total)}
                                </span>
                            </li>
                        ))}
                    </ul>
                    <div className="mt-3 space-y-1 text-zinc-500">
                        <p className="flex justify-between">
                            <span>Subtotal</span>
                            <span>{formatPrice(order.subtotal)}</span>
                        </p>
                        <p className="flex justify-between">
                            <span>Entrega</span>
                            <span>
                                {order.deliveryFee === 0
                                    ? 'Grátis'
                                    : formatPrice(order.deliveryFee)}
                            </span>
                        </p>
                        <p className="flex justify-between font-semibold text-zinc-900">
                            <span>Total</span>
                            <span>{formatPrice(order.total)}</span>
                        </p>
                    </div>
                </Section>

                <Section title="Etapas">
                    <ol className="space-y-2">
                        {order.statusHistory.map((event, i) => (
                            <li key={i}>
                                <p className="text-zinc-700">
                                    <span className="font-medium">
                                        {getStatusLabel(event.status)}
                                    </span>{' '}
                                    <span className="text-zinc-400">
                                        · {getActorLabel(event.actorRole)} ·{' '}
                                        {formatDateTime(event.createdAt)}
                                    </span>
                                </p>
                                {event.note && (
                                    <p className="text-zinc-500">
                                        {event.note}
                                    </p>
                                )}
                            </li>
                        ))}
                    </ol>
                </Section>
            </div>
        </Modal>
    )
}

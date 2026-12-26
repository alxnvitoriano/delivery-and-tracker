import { useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { Loader2Icon, RotateCcwIcon } from 'lucide-react'
import type { Order } from '../../types'
import { useAuth } from '../../context/useAuth'
import { errorMessage } from '../../services/api'
import { retryRefund } from '../../services/orders'
import { formatZip } from '../../utils/address'
import {
    formatDateTime,
    formatOrderId,
    getActorLabel,
    getPaymentLabel,
    getPaymentStatusLabel,
    getStatusLabel,
    isOnlinePayment,
} from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'
import ItemOptions from '../ItemOptions'
import Modal from '../Modal'
import OrderStatusBadge from '../OrderStatusBadge'

interface Props {
    order: Order
    onClose: () => void
    // o pedido mudou aqui dentro (estorno feito)
    onUpdated: (order: Order) => void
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
export default function OrderDetailsModal({
    order,
    onClose,
    onUpdated,
}: Props) {
    const { shippingAddress: address, customer, payment } = order
    const [refunding, setRefunding] = useState(false)
    // o dinheiro online fica na conta da plataforma: só o ADMIN refaz o estorno
    const canRetryRefund = useAuth().user?.role === 'ADMIN'

    const paymentLine = () => {
        if (!isOnlinePayment(order.paymentMethod) || !payment)
            return order.paidAt
                ? `Pago em ${formatDateTime(order.paidAt)}`
                : 'Pagamento na entrega'
        const status = getPaymentStatusLabel(payment.status)
        if (payment.status === 'APPROVED' && order.paidAt)
            return `Pago online em ${formatDateTime(order.paidAt)}`
        if (payment.status === 'REFUNDED' && payment.refundedAt)
            return `${status} em ${formatDateTime(payment.refundedAt)}`
        return status
    }

    const handleRetryRefund = async () => {
        setRefunding(true)
        try {
            const updated = await retryRefund(order.id)
            onUpdated(updated)
            toast.success('Valor estornado ao cliente')
        } catch (err) {
            toast.error(
                errorMessage(err, 'O estorno falhou de novo. Tente mais tarde.')
            )
        } finally {
            setRefunding(false)
        }
    }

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
                    <p className="text-zinc-500">{paymentLine()}</p>
                    {payment?.status === 'REFUND_FAILED' && (
                        <div className="mt-2 rounded-xl bg-red-50 p-3">
                            <p className="text-red-700">
                                O pedido foi cancelado, mas o estorno no Mercado
                                Pago falhou. O cliente ainda não recebeu o valor
                                de volta.
                                {!canRetryRefund &&
                                    ' Fale com a plataforma para refazer o estorno.'}
                            </p>
                            {canRetryRefund && (
                            <button
                                type="button"
                                onClick={handleRetryRefund}
                                disabled={refunding}
                                className="mt-2 flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                            >
                                {refunding ? (
                                    <Loader2Icon className="size-3.5 animate-spin" />
                                ) : (
                                    <RotateCcwIcon className="size-3.5" />
                                )}
                                Tentar estorno de novo
                            </button>
                            )}
                        </div>
                    )}
                </Section>

                <Section title="Itens">
                    <ul className="space-y-1">
                        {order.items.map((item, i) => (
                            <li
                                key={i}
                                className="flex justify-between gap-3"
                            >
                                <div className="min-w-0 text-zinc-700">
                                    {item.quantity}x {item.name}{' '}
                                    <span className="text-zinc-400">
                                        ({item.unit})
                                    </span>
                                    <ItemOptions
                                        options={item.options}
                                        showPrices
                                        className="pl-4 text-xs text-zinc-500"
                                    />
                                </div>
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
                        {/* pedidos de antes da taxa têm 0 */}
                        {order.platformFee > 0 && (
                            <p className="flex justify-between">
                                <span>Taxa de serviço (MucuriFood)</span>
                                <span>{formatPrice(order.platformFee)}</span>
                            </p>
                        )}
                        <p className="flex justify-between font-semibold text-zinc-900">
                            <span>Total</span>
                            <span>{formatPrice(order.total)}</span>
                        </p>
                    </div>
                    {order.platformFee > 0 && order.status !== 'CANCELLED' && (
                        <p className="border-app-border mt-3 flex justify-between border-t border-dashed pt-3 font-semibold text-zinc-900">
                            <span>Fica com a loja</span>
                            <span>
                                {formatPrice(order.total - order.platformFee)}
                            </span>
                        </p>
                    )}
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

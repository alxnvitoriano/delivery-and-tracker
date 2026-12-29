import { useEffect, useEffectEvent, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
    ArrowLeftIcon,
    HourglassIcon,
    MapPinIcon,
    MessageCircleIcon,
    PhoneIcon,
    StoreIcon,
    WalletIcon,
    XCircleIcon,
} from 'lucide-react'
import type { Order } from '../types'
import ItemOptions from '../components/ItemOptions'
import LoadError from '../components/LoadError'
import Loading from '../components/Loading'
import OrderStatusBadge from '../components/OrderStatusBadge'
import ReasonModal from '../components/ReasonModal'
import OrderOTP from '../components/OrderTracking/OrderOTP'
import LiveMap from '../components/OrderTracking/LiveMap'
import OrderReviews from '../components/OrderTracking/OrderReviews'
import OrderTimeLine from '../components/OrderTracking/OrderTimeLine'
import PixPayment from '../components/OrderTracking/PixPayment'
import { getVehicleLabel } from '../components/Admin/vehicleOptions'
import { useRemoteData } from '../hooks/useRemoteData'
import { ApiError, errorMessage } from '../services/api'
import { cancelOrder, getOrder } from '../services/orders'
import { formatZip } from '../utils/address'
import { phoneLinks } from '../utils/stores'
import {
    canCustomerCancel,
    countUnits,
    formatDateTime,
    formatOrderId,
    getPaymentLabel,
    isFinalStatus,
    isOnlinePayment,
} from '../utils/orders'
import { formatPrice } from '../utils/pricing'

// a página confere o andamento sozinha enquanto o pedido não termina; em rota,
// no mesmo ritmo em que o entregador envia a posição
const REFRESH_MS = 30_000
const ON_THE_WAY_REFRESH_MS = 15_000
// esperando o Pix ou a análise do cartão: a API consulta o Mercado Pago a cada 5 s
const AWAITING_PAYMENT_REFRESH_MS = 5_000

const onlinePaymentDetail = (order: Order) => {
    const payment = order.payment
    switch (payment?.status) {
        case 'APPROVED':
            return order.paidAt
                ? `Pago em ${formatDateTime(order.paidAt)}.`
                : 'Pagamento aprovado.'
        case 'REJECTED':
            return payment.message ?? 'Pagamento recusado. Nada foi cobrado.'
        case 'EXPIRED':
            return 'O Pix venceu sem pagamento. Nada foi cobrado.'
        case 'CANCELLED':
            // o cartão em análise ainda pode ser aprovado; aí o valor é estornado
            return order.paymentMethod === 'PIX'
                ? 'Cobrança cancelada. Nada foi cobrado.'
                : 'Cobrança cancelada. Se algum valor for cobrado, ele volta automaticamente.'
        case 'REFUNDED':
            return `Valor estornado${payment.refundedAt ? ` em ${formatDateTime(payment.refundedAt)}` : ''}. Ele volta pela mesma forma de pagamento.`
        case 'REFUND_FAILED':
            return 'Estorno em andamento: a loja vai concluir a devolução do valor.'
        default:
            return order.paymentMethod === 'PIX'
                ? 'Aguardando o Pix.'
                : 'Pagamento em análise pelo Mercado Pago.'
    }
}

const paymentDetail = (order: Order) => {
    if (isOnlinePayment(order.paymentMethod)) return onlinePaymentDetail(order)
    if (order.paidAt)
        return `Pago na entrega em ${formatDateTime(order.paidAt)}.`
    if (order.paymentMethod === 'CARD_ON_DELIVERY')
        return 'O entregador leva a maquininha.'
    if (order.changeFor)
        return `Troco para ${formatPrice(order.changeFor)} (${formatPrice(order.changeFor - order.total)} de troco).`
    return 'Sem necessidade de troco.'
}

const OrdersTracking = () => {
    const { id = '' } = useParams()
    const { data, error, reload, lastData, mutate } = useRemoteData(
        `order|${id}`,
        (signal) => getOrder(id, signal)
    )
    // durante a atualização periódica, continua mostrando o que já tinha
    const order = data ?? (lastData?.id === id ? lastData : undefined)
    const active = order !== undefined && !isFinalStatus(order.status)

    const [cancelOpen, setCancelOpen] = useState(false)

    const refresh = useEffectEvent(() => {
        // aba escondida: espera o cliente voltar para não gastar à toa
        if (document.visibilityState === 'visible') reload()
    })
    const awaitingPayment = order?.status === 'AWAITING_PAYMENT'
    const refreshMs = awaitingPayment
        ? AWAITING_PAYMENT_REFRESH_MS
        : order?.status === 'OUT_FOR_DELIVERY'
          ? ON_THE_WAY_REFRESH_MS
          : REFRESH_MS
    useEffect(() => {
        if (!active) return
        const timer = setInterval(refresh, refreshMs)
        return () => clearInterval(timer)
    }, [active, refreshMs])

    const handleCancel = async (reason: string) => {
        if (!order) return
        let cancelled: Order
        try {
            cancelled = await cancelOrder(order.id, reason)
        } catch (err) {
            // o pedido pode ter mudado de etapa nesse meio tempo
            reload()
            throw err
        }
        mutate(() => cancelled)
        setCancelOpen(false)
        toast.success(
            cancelled.payment?.status === 'REFUNDED'
                ? 'Pedido cancelado. O valor foi estornado.'
                : 'Pedido cancelado'
        )
    }

    if (!order) {
        if (error instanceof ApiError && error.status === 404) {
            return (
                <div className="bg-app-cream min-h-screen px-4 py-16 text-center">
                    <h1 className="text-app-green mb-2 text-lg font-semibold">
                        Pedido não encontrado
                    </h1>
                    <p className="text-app-text-light mb-5 text-sm">
                        Confira o link ou veja a lista dos seus pedidos.
                    </p>
                    <Link
                        to="/orders"
                        className="bg-app-green hover:bg-app-green-light inline-flex rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors"
                    >
                        Meus pedidos
                    </Link>
                </div>
            )
        }
        return (
            <div className="bg-app-cream min-h-screen">
                {error ? (
                    <LoadError
                        title="Não foi possível carregar o pedido"
                        message={errorMessage(error)}
                        onRetry={reload}
                    />
                ) : (
                    <Loading />
                )}
            </div>
        )
    }

    const partner = active ? order.deliveryPartner : null

    return (
        <div className="bg-app-cream mb-20 min-h-screen">
            <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
                <Link
                    to="/orders"
                    className="text-app-text-light hover:text-app-green mb-6 inline-flex items-center gap-2 text-sm transition-colors"
                >
                    <ArrowLeftIcon className="size-4" /> Voltar aos pedidos
                </Link>

                <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-app-green text-2xl font-semibold">
                            Pedido {formatOrderId(order.id)}
                        </h1>
                        <p className="text-app-text-light text-sm">
                            Feito em {formatDateTime(order.createdAt)}
                        </p>
                    </div>
                    <OrderStatusBadge
                        status={order.status}
                        className="px-4 py-1.5 text-sm"
                    />
                </div>

                <div className="grid gap-6 lg:grid-cols-3">
                    {/* ANDAMENTO */}
                    <div className="space-y-6 lg:col-span-2">
                        {awaitingPayment && order.payment?.pix && (
                            <PixPayment
                                pix={order.payment.pix}
                                expiresAt={order.payment.expiresAt}
                                total={order.total}
                                onExpire={reload}
                            />
                        )}
                        {awaitingPayment &&
                            order.paymentMethod === 'CARD_ONLINE' && (
                                <div className="flex items-start gap-3 rounded-2xl bg-white p-5">
                                    <HourglassIcon className="text-app-orange mt-0.5 size-5 shrink-0" />
                                    <div>
                                        <p className="text-app-green text-sm font-semibold">
                                            Pagamento em análise
                                        </p>
                                        <p className="text-app-text-light text-sm">
                                            O Mercado Pago está conferindo o
                                            cartão. Assim que aprovar, o pedido
                                            vai para a loja. Esta página
                                            atualiza sozinha.
                                        </p>
                                    </div>
                                </div>
                            )}
                        {order.deliveryCode && (
                            <OrderOTP code={order.deliveryCode} />
                        )}
                        {order.status === 'DELIVERED' && (
                            <OrderReviews order={order} />
                        )}
                        <LiveMap order={order} />
                        <OrderTimeLine order={order} />

                        {partner && (
                            <div className="flex items-center justify-between rounded-2xl bg-white p-5">
                                <div className="flex items-center gap-3">
                                    <div className="bg-app-green flex-center size-11 rounded-full">
                                        <span className="text-sm font-semibold text-white">
                                            {partner.name.charAt(0)}
                                        </span>
                                    </div>
                                    <div>
                                        <p className="text-app-green text-sm font-semibold">
                                            {partner.name}
                                        </p>
                                        <p className="text-app-text-light text-xs">
                                            Entregador ·{' '}
                                            {getVehicleLabel(
                                                partner.vehicleType
                                            )}
                                        </p>
                                    </div>
                                </div>
                                {partner.phone && (
                                    <a
                                        href={`tel:${partner.phone}`}
                                        aria-label={`Ligar para ${partner.name}`}
                                        className="bg-app-cream hover:bg-app-cream-dark rounded-xl p-2.5 transition-colors"
                                    >
                                        <PhoneIcon className="text-app-green size-4" />
                                    </a>
                                )}
                            </div>
                        )}

                        {canCustomerCancel(order.status) && (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5">
                                <p className="text-app-text-light text-sm">
                                    {awaitingPayment
                                        ? 'Desistiu? Cancele e a cobrança é cancelada também.'
                                        : 'Mudou de ideia? Dá para cancelar até a loja passar o pedido para um entregador.'}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setCancelOpen(true)}
                                    className="flex items-center gap-1.5 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100"
                                >
                                    <XCircleIcon className="size-4" />
                                    Cancelar pedido
                                </button>
                            </div>
                        )}
                    </div>

                    {/* DETALHES */}
                    <div className="space-y-5">
                        <StoreContact order={order} />

                        <div className="rounded-2xl bg-white p-5">
                            <h2 className="text-app-green mb-3 flex items-center gap-2 text-sm font-semibold">
                                <MapPinIcon className="size-4" />
                                Endereço de entrega
                            </h2>
                            <p className="text-app-text-light text-sm leading-relaxed">
                                <span className="text-app-green font-medium">
                                    {order.shippingAddress.label}
                                </span>
                                <br />
                                {order.shippingAddress.address}
                                <br />
                                {order.shippingAddress.city} -{' '}
                                {order.shippingAddress.state}
                                <br />
                                CEP {formatZip(order.shippingAddress.zip)}
                            </p>
                        </div>

                        <div className="rounded-2xl bg-white p-5">
                            <h2 className="text-app-green mb-3 flex items-center gap-2 text-sm font-semibold">
                                <WalletIcon className="size-4" />
                                Pagamento
                            </h2>
                            <p className="text-app-green text-sm font-medium">
                                {getPaymentLabel(order.paymentMethod)}
                            </p>
                            <p className="text-app-text-light text-sm">
                                {paymentDetail(order)}
                            </p>
                        </div>

                        <div className="rounded-2xl bg-white p-5">
                            <h2 className="text-app-green mb-3 text-sm font-semibold">
                                Itens ({countUnits(order)})
                            </h2>
                            <ul className="space-y-3">
                                {order.items.map((item, i) => (
                                    <li
                                        key={i}
                                        className="flex items-center gap-3"
                                    >
                                        <img
                                            src={item.image}
                                            alt={item.name}
                                            className="size-10 rounded-lg object-cover"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-app-green truncate text-sm font-medium">
                                                {item.name}
                                            </p>
                                            <ItemOptions
                                                options={item.options}
                                                showPrices
                                            />
                                            <p className="text-app-text-light text-xs">
                                                {item.quantity} x{' '}
                                                {formatPrice(item.price)}
                                            </p>
                                        </div>
                                        <span className="text-sm font-semibold">
                                            {formatPrice(item.total)}
                                        </span>
                                    </li>
                                ))}
                            </ul>

                            <div className="border-app-border mt-4 space-y-1.5 border-t pt-3 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-app-text-light">
                                        Subtotal
                                    </span>
                                    <span>{formatPrice(order.subtotal)}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-app-text-light">
                                        Entrega
                                    </span>
                                    {order.deliveryFee === 0 ? (
                                        <span className="text-app-success font-medium">
                                            Grátis
                                        </span>
                                    ) : (
                                        <span>
                                            {formatPrice(order.deliveryFee)}
                                        </span>
                                    )}
                                </div>
                                {/* pedidos de antes da taxa têm 0 */}
                                {order.platformFee > 0 && (
                                    <div className="flex justify-between">
                                        <span className="text-app-text-light">
                                            Taxa de serviço
                                        </span>
                                        <span>
                                            {formatPrice(order.platformFee)}
                                        </span>
                                    </div>
                                )}
                                <div className="border-app-border text-app-green flex justify-between border-t pt-2 text-base font-semibold">
                                    <span>Total</span>
                                    <span>{formatPrice(order.total)}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {cancelOpen && (
                <ReasonModal
                    title="Cancelar pedido"
                    description={
                        order.payment?.status === 'APPROVED'
                            ? 'Os itens voltam para a loja e o valor pago é estornado. Se quiser, conte o motivo.'
                            : 'Os itens voltam para a loja. Se quiser, conte o motivo.'
                    }
                    required={false}
                    confirmLabel="Cancelar pedido"
                    busyLabel="Cancelando..."
                    onConfirm={handleCancel}
                    onClose={() => setCancelOpen(false)}
                />
            )}
        </div>
    )
}

export default OrdersTracking

// A loja do pedido: o cliente abre o cardápio ou fala com ela
function StoreContact({ order }: { order: Order }) {
    const links = phoneLinks(order.store.phone)
    return (
        <div className="rounded-2xl bg-white p-5">
            <h2 className="text-app-green mb-3 flex items-center gap-2 text-sm font-semibold">
                <StoreIcon className="size-4" />
                Loja
            </h2>
            <Link
                to={`/lojas/${order.store.slug}`}
                className="text-app-green text-sm font-medium hover:underline"
            >
                {order.store.name}
            </Link>
            {links ? (
                <div className="mt-3 flex flex-wrap gap-2">
                    <a
                        href={links.call}
                        className="bg-app-cream hover:bg-app-cream-dark text-app-green flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                    >
                        <PhoneIcon className="size-3.5" />
                        Ligar para a loja
                    </a>
                    <a
                        href={links.whatsapp}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 rounded-xl bg-green-50 px-3 py-2 text-xs font-medium text-green-800 transition-colors hover:bg-green-100"
                    >
                        <MessageCircleIcon className="size-3.5" />
                        WhatsApp
                    </a>
                </div>
            ) : null}
        </div>
    )
}

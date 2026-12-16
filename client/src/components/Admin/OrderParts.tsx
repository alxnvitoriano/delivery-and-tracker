import type { Order } from '../../types'
import { countUnits, isOnlinePayment } from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'

// Partes de um pedido nas listas do admin, usadas na tabela (telas largas) e
// no cartão (celular e tablet). Os nomes têm largura máxima e são cortados,
// para a tabela caber no painel.

export function OrderCustomer({ order }: { order: Order }) {
    return (
        <div className="max-w-56 min-w-0">
            <p className="truncate font-medium text-zinc-900">
                {order.customer.name}
            </p>
            <p className="truncate text-xs text-zinc-500">
                {order.customer.phone || order.customer.email || 'Sem contato'}
            </p>
        </div>
    )
}

export function OrderTotal({ order }: { order: Order }) {
    const units = countUnits(order)
    return (
        <div>
            <p className="font-medium">{formatPrice(order.total)}</p>
            <p className="text-xs text-zinc-500">
                {units} {units === 1 ? 'item' : 'itens'}
                {isOnlinePayment(order.paymentMethod) && ' · pago online'}
            </p>
            {order.payment?.status === 'REFUND_FAILED' && (
                <p className="mt-1 inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                    Estorno pendente
                </p>
            )}
        </div>
    )
}

export function OrderPartner({
    partner,
}: {
    partner: Order['deliveryPartner']
}) {
    if (!partner)
        return <span className="text-xs text-zinc-400">Sem entregador</span>
    return (
        <div className="flex max-w-48 min-w-0 items-center gap-2">
            <div className="flex-center bg-app-green size-6 shrink-0 rounded-full">
                <span className="text-[10px] font-semibold text-white">
                    {partner.name.charAt(0)}
                </span>
            </div>
            <div className="min-w-0">
                <p className="truncate text-xs font-medium text-zinc-900">
                    {partner.name}
                </p>
                <p className="text-[10px] text-zinc-500">{partner.phone}</p>
            </div>
        </div>
    )
}

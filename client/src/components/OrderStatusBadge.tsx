import type { OrderStatus } from '../types'
import { getStatusColor, getStatusLabel } from '../utils/orders'

interface Props {
    status: OrderStatus
    className?: string
}

// Selo colorido com o nome da etapa do pedido
const OrderStatusBadge = ({ status, className = 'px-2.5 py-1 text-xs' }: Props) => (
    <span
        className={`inline-block rounded-full font-semibold whitespace-nowrap ${getStatusColor(status)} ${className}`}
    >
        {getStatusLabel(status)}
    </span>
)

export default OrderStatusBadge

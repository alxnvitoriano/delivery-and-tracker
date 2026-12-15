import type { Order, OrderStatus, PaymentMethod, UserRole } from '../types'

// Etapas do pedido no caminho normal, na ordem da linha do tempo
export const ORDER_STEPS: readonly OrderStatus[] = [
    'PENDING',
    'CONFIRMED',
    'ASSIGNED',
    'PACKED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
]

// todas as etapas, para os filtros da loja
export const ORDER_STATUSES: readonly OrderStatus[] = [
    ...ORDER_STEPS,
    'CANCELLED',
]

const STATUS_LABELS: Record<OrderStatus, string> = {
    PENDING: 'Aguardando confirmação',
    CONFIRMED: 'Confirmado',
    ASSIGNED: 'Atribuído ao entregador',
    PACKED: 'Embalado',
    OUT_FOR_DELIVERY: 'Saiu para entrega',
    DELIVERED: 'Entregue',
    CANCELLED: 'Cancelado',
}

const STATUS_COLORS: Record<OrderStatus, string> = {
    PENDING: 'bg-blue-100 text-blue-700',
    CONFIRMED: 'bg-indigo-100 text-indigo-700',
    ASSIGNED: 'bg-cyan-100 text-cyan-700',
    PACKED: 'bg-amber-100 text-amber-700',
    OUT_FOR_DELIVERY: 'bg-app-orange/10 text-app-orange',
    DELIVERED: 'bg-green-100 text-green-700',
    CANCELLED: 'bg-red-100 text-red-700',
}

export const getStatusLabel = (status: OrderStatus) => STATUS_LABELS[status]

export const getStatusColor = (status: OrderStatus) => STATUS_COLORS[status]

// terminou: entregue ou cancelado
export const isFinalStatus = (status: OrderStatus) =>
    status === 'DELIVERED' || status === 'CANCELLED'

// o cliente cancela até a loja passar o pedido a um entregador
export const canCustomerCancel = (status: OrderStatus) =>
    status === 'PENDING' || status === 'CONFIRMED'

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
    CASH: 'Dinheiro na entrega',
    CARD_ON_DELIVERY: 'Cartão na entrega',
}

export const getPaymentLabel = (method: PaymentMethod) =>
    PAYMENT_LABELS[method]

// quem mudou a etapa, na linha do tempo
const ACTOR_LABELS: Record<UserRole, string> = {
    CLIENTE: 'Cliente',
    ADMIN: 'Loja',
    ENTREGADOR: 'Entregador',
}

export const getActorLabel = (role: UserRole) => ACTOR_LABELS[role]

// os 6 últimos caracteres do id: #69D366
export const formatOrderId = (id: string) => `#${id.slice(-6).toUpperCase()}`

// unidades do pedido (2 bananas + 1 leite = 3)
export const countUnits = (order: Pick<Order, 'items'>) =>
    order.items.reduce((sum, item) => sum + item.quantity, 0)

export const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('pt-BR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    })

export const formatDateTime = (iso: string) =>
    new Date(iso).toLocaleString('pt-BR', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    })

import { statusColors } from '../assets/assets'
import type { Order } from '../types'

// etapas do pedido, na ordem: as mesmas da linha do tempo que o cliente vê no rastreio
export const ORDER_STATUSES: readonly string[] = [
    'Aguardando Confirmação',
    'Confirmado',
    'Atribuido ao entregador',
    'Embalado',
    'Saiu para entrega',
    'Entregue',
    'Cancelado',
]

export const ASSIGNED_STATUS = 'Atribuido ao entregador'

export const getStatusColor = (status: string) =>
    statusColors[status] ?? 'bg-zinc-100 text-zinc-600'

// os 6 últimos caracteres do id: #69D366
export const formatOrderId = (id: string) => `#${id.slice(-6).toUpperCase()}`

export const getCustomer = (order: Order) =>
    typeof order.user === 'string'
        ? { name: '', email: '' }
        : { name: order.user.name, email: order.user.email }

import {
    BanknoteIcon,
    CreditCardIcon,
    QrCodeIcon,
    WalletIcon,
    type LucideIcon,
} from 'lucide-react'
import type { PaymentMethod } from '../../types'
import { getPaymentLabel } from '../../utils/orders'

export interface PaymentOption {
    id: PaymentMethod
    label: string
    description: string
    icon: LucideIcon
}

// online, pelo Mercado Pago: o pedido só vai para a loja depois de pago
export const ONLINE_OPTIONS: PaymentOption[] = [
    {
        id: 'PIX',
        label: getPaymentLabel('PIX'),
        description: 'Aprovação imediata',
        icon: QrCodeIcon,
    },
    {
        id: 'CARD_ONLINE',
        label: getPaymentLabel('CARD_ONLINE'),
        description: 'Pague agora, pelo Mercado Pago',
        icon: CreditCardIcon,
    },
]

// na entrega: o pedido fica pago quando é entregue
export const DELIVERY_OPTIONS: PaymentOption[] = [
    {
        id: 'CARD_ON_DELIVERY',
        label: getPaymentLabel('CARD_ON_DELIVERY'),
        description: 'Débito ou crédito na maquininha',
        icon: WalletIcon,
    },
    {
        id: 'CASH',
        label: getPaymentLabel('CASH'),
        description: 'Pague ao receber o pedido',
        icon: BanknoteIcon,
    },
]

// a API aceita troco para até R$ 1.000
export const MAX_CHANGE_FOR = 1000

import {
    BanknoteIcon,
    CreditCardIcon,
    QrCodeIcon,
    WalletIcon,
    type LucideIcon,
} from 'lucide-react'
import type { PaymentMethod } from '../../types'
import { getPaymentLabel } from '../../utils/orders'

interface PaymentOption {
    id: PaymentMethod
    label: string
    description: string
    icon: LucideIcon
}

// Por enquanto, só pagamento na entrega: o pedido fica pago quando é entregue
export const PAYMENT_OPTIONS: PaymentOption[] = [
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

// pagamentos online: aparecem desabilitados, com o selo "Em breve"
export const COMING_SOON_OPTIONS: Omit<PaymentOption, 'id'>[] = [
    {
        label: 'Pix',
        description: 'Aprovação imediata',
        icon: QrCodeIcon,
    },
    {
        label: 'Cartão de crédito online',
        description: 'Visa, Mastercard e Amex',
        icon: CreditCardIcon,
    },
]

// a API aceita troco para até R$ 1.000
export const MAX_CHANGE_FOR = 1000

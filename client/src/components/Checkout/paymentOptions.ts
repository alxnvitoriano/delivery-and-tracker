import {
    BanknoteIcon,
    CreditCardIcon,
    QrCodeIcon,
    WalletIcon,
    type LucideIcon,
} from 'lucide-react'
import type { PaymentMethod } from '../../types'

interface PaymentOption {
    id: PaymentMethod
    label: string
    description: string
    icon: LucideIcon
}

export const PAYMENT_OPTIONS: PaymentOption[] = [
    {
        id: 'pix',
        label: 'Pix',
        description: 'Aprovação imediata',
        icon: QrCodeIcon,
    },
    {
        id: 'credit_card',
        label: 'Cartão de crédito',
        description: 'Visa, Mastercard e Amex',
        icon: CreditCardIcon,
    },
    {
        id: 'card_on_delivery',
        label: 'Cartão na entrega',
        description: 'Débito ou crédito na maquininha',
        icon: WalletIcon,
    },
    {
        id: 'cash',
        label: 'Dinheiro na entrega',
        description: 'Pague ao receber o pedido',
        icon: BanknoteIcon,
    },
]

export const getPaymentLabel = (method: PaymentMethod | null) =>
    PAYMENT_OPTIONS.find((option) => option.id === method)?.label ?? ''

import type { ShowcaseStore, StoreStatus } from '../types'
import { formatPrice } from './pricing'

// situação da loja na vitrine, como a plataforma decide
export const STORE_STATUS_LABELS: Record<StoreStatus, string> = {
    PENDING: 'Aguardando aprovação',
    ACTIVE: 'Na vitrine',
    SUSPENDED: 'Suspensa',
    REJECTED: 'Recusada',
}

type DeliveryInfo = Pick<
    ShowcaseStore,
    'deliveryFee' | 'freeDeliveryAbove' | 'minOrder'
>

// "Entrega R$ 4,99 · grátis acima de R$ 60,00"
export const deliveryText = ({
    deliveryFee,
    freeDeliveryAbove,
}: DeliveryInfo) => {
    const fee =
        deliveryFee === 0
            ? 'Entrega grátis'
            : `Entrega ${formatPrice(deliveryFee)}`
    return deliveryFee > 0 && freeDeliveryAbove !== null
        ? `${fee} · grátis acima de ${formatPrice(freeDeliveryAbove)}`
        : fee
}

// null quando a loja não tem pedido mínimo
export const minOrderText = ({ minOrder }: DeliveryInfo) =>
    minOrder > 0 ? `Pedido mínimo ${formatPrice(minOrder)}` : null

// Telefone da loja em link: "tel:" para ligar e "wa.me" para o WhatsApp. O
// WhatsApp pede o número com o código do país; DDD + número (10 ou 11 dígitos)
// ganha o 55 do Brasil. null quando não dá para montar o link.
export const phoneLinks = (phone: string) => {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10) return null
    const international =
        digits.length <= 11 ? `55${digits}` : digits.replace(/^0+/, '')
    return {
        call: `tel:+${international}`,
        whatsapp: `https://wa.me/${international}`,
    }
}

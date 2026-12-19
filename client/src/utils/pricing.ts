const currency = import.meta.env.VITE_CURRENCY_SYMBOL || 'R$'

// regras de entrega de cada loja (as mesmas do server)
export interface DeliveryRules {
    deliveryFee: number
    // null: a entrega nunca é grátis
    freeDeliveryAbove: number | null
}

// grátis só quando o subtotal passa do valor da loja
export const deliveryFeeFor = (subtotal: number, rules: DeliveryRules) =>
    rules.freeDeliveryAbove !== null && subtotal > rules.freeDeliveryAbove
        ? 0
        : rules.deliveryFee

// formato brasileiro: R$ 1.234,56
const amount = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
})

export const formatPrice = (value: number) =>
    `${currency} ${amount.format(value)}`

// aceita "100", "100.50", "100,50" e "1.000,50"
export const parsePrice = (value: string) =>
    Number(
        value.includes(',') ? value.replace(/\./g, '').replace(',', '.') : value
    )

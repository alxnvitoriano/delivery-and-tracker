const currency = import.meta.env.VITE_CURRENCY_SYMBOL || 'R$'

export const FREE_DELIVERY_THRESHOLD = 60
export const DELIVERY_FEE = 4.99

export const getDeliveryFee = (subtotal: number) =>
    subtotal > FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE

export const formatPrice = (value: number) => `${currency} ${value.toFixed(2)}`

// aceita "100", "100.50", "100,50" e "1.000,50"
export const parsePrice = (value: string) =>
    Number(
        value.includes(',') ? value.replace(/\./g, '').replace(',', '.') : value
    )

import type { OrdersConfig } from '../config/env.js'

type DeliveryPricing = Pick<OrdersConfig, 'deliveryFeeCents' | 'freeDeliveryAboveCents'>

// Frete do pedido: grátis quando o subtotal passa do limite (a mesma regra que o front mostra)
export const deliveryFeeFor = (subtotalCents: number, pricing: DeliveryPricing): number =>
    subtotalCents > pricing.freeDeliveryAboveCents ? 0 : pricing.deliveryFeeCents

export const toReais = (cents: number): number => cents / 100

// 1234 -> "12,34", para mensagens
export const formatReais = (cents: number): string => (cents / 100).toFixed(2).replace('.', ',')

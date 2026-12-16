import type { OrdersConfig } from '../config/env.js'

type DeliveryPricing = Pick<OrdersConfig, 'deliveryFeeCents' | 'freeDeliveryAboveCents'>

// Frete do pedido: grátis quando o subtotal passa do limite (a mesma regra que o front mostra)
export const deliveryFeeFor = (subtotalCents: number, pricing: DeliveryPricing): number =>
    subtotalCents > pricing.freeDeliveryAboveCents ? 0 : pricing.deliveryFeeCents

export const toReais = (cents: number): number => cents / 100

const reais = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// 123456 -> "1.234,56", para mensagens (o mesmo formato do front)
export const formatReais = (cents: number): string => reais.format(cents / 100)

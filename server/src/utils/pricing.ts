import type { Store } from '../generated/prisma/client.js'

type DeliveryPricing = Pick<Store, 'deliveryFeeCents' | 'freeDeliveryAboveCents'>

// Frete do pedido, pelas regras da loja: grátis quando o subtotal passa do
// limite (a mesma regra que o front mostra); sem limite, nunca grátis
export const deliveryFeeFor = (subtotalCents: number, pricing: DeliveryPricing): number =>
    pricing.freeDeliveryAboveCents !== null && subtotalCents > pricing.freeDeliveryAboveCents
        ? 0
        : pricing.deliveryFeeCents

export const toReais = (cents: number): number => cents / 100

const reais = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// 123456 -> "1.234,56", para mensagens (o mesmo formato do front)
export const formatReais = (cents: number): string => reais.format(cents / 100)

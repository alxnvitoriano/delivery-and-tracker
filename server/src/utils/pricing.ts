import type { Store } from '../generated/prisma/client.js'

type DeliveryPricing = Pick<Store, 'deliveryFeeCents' | 'freeDeliveryAboveCents'>

// Frete do pedido, pelas regras da loja: grátis quando o subtotal passa do
// limite (a mesma regra que o front mostra); sem limite, nunca grátis
export const deliveryFeeFor = (subtotalCents: number, pricing: DeliveryPricing): number =>
    pricing.freeDeliveryAboveCents !== null && subtotalCents > pricing.freeDeliveryAboveCents
        ? 0
        : pricing.deliveryFeeCents

// Taxa de serviço da plataforma, somada ao total de cada pedido: quem paga é o
// cliente, e a loja fica com os produtos e a entrega. O site usa o mesmo valor
// no carrinho, no cadastro da loja e nos termos (client/src/utils/pricing.ts).
export const PLATFORM_FEE_CENTS = 99

export const toReais = (cents: number): number => cents / 100

const reais = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// 123456 -> "1.234,56", para mensagens (o mesmo formato do front)
export const formatReais = (cents: number): string => reais.format(cents / 100)

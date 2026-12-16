import { describe, expect, it } from 'vitest'
import type { OrderStatus, PaymentMethod, PaymentStatus } from '../types'
import {
    ORDER_STATUSES,
    canCustomerCancel,
    countUnits,
    formatOrderId,
    formatRemaining,
    getActorLabel,
    getPaymentLabel,
    getPaymentStatusLabel,
    getStatusLabel,
    isFinalStatus,
    isOnlinePayment,
} from './orders'

describe('formatOrderId', () => {
    it('mostra os 6 últimos caracteres em maiúsculas', () => {
        expect(formatOrderId('d6ad7172-e76b-429f-b065-9dc19b079c3f')).toBe(
            '#079C3F'
        )
    })
})

describe('countUnits', () => {
    it('soma as quantidades dos itens', () => {
        expect(countUnits({ items: [] })).toBe(0)
        const items = [{ quantity: 2 }, { quantity: 1 }] as Parameters<
            typeof countUnits
        >[0]['items']
        expect(countUnits({ items })).toBe(3)
    })
})

describe('etapas do pedido', () => {
    it('toda etapa tem nome em português', () => {
        for (const status of ORDER_STATUSES)
            expect(getStatusLabel(status)).toMatch(/^[A-ZÀ-Ú]/)
    })

    it('só entregue e cancelado encerram o pedido', () => {
        const finals = ORDER_STATUSES.filter(isFinalStatus)
        expect(finals).toEqual<OrderStatus[]>(['DELIVERED', 'CANCELLED'])
    })

    it('o cliente cancela até a loja passar o pedido a um entregador', () => {
        const cancellable = ORDER_STATUSES.filter(canCustomerCancel)
        expect(cancellable).toEqual<OrderStatus[]>(['PENDING', 'CONFIRMED'])
        // e também enquanto não paga o Pix (a loja nem vê o pedido ainda)
        expect(canCustomerCancel('AWAITING_PAYMENT')).toBe(true)
        expect(getStatusLabel('AWAITING_PAYMENT')).toBe('Aguardando pagamento')
    })

    it('a loja não filtra pedidos aguardando pagamento: eles não aparecem para ela', () => {
        expect(ORDER_STATUSES).not.toContain('AWAITING_PAYMENT')
    })

    it('mudança sem papel foi feita pelo pagamento online', () => {
        expect(getActorLabel(null)).toBe('Pagamento')
        expect(getActorLabel('ADMIN')).toBe('Loja')
    })
})

describe('pagamento', () => {
    const methods: PaymentMethod[] = [
        'CASH',
        'CARD_ON_DELIVERY',
        'PIX',
        'CARD_ONLINE',
    ]

    it('Pix e cartão online são pagos antes, pelo Mercado Pago', () => {
        expect(methods.filter(isOnlinePayment)).toEqual(['PIX', 'CARD_ONLINE'])
        for (const method of methods)
            expect(getPaymentLabel(method)).toMatch(/^[A-ZÀ-Ú]/)
    })

    it('todo status da cobrança tem nome em português', () => {
        const statuses: PaymentStatus[] = [
            'PENDING',
            'APPROVED',
            'REJECTED',
            'EXPIRED',
            'CANCELLED',
            'REFUNDED',
            'REFUND_FAILED',
        ]
        for (const status of statuses)
            expect(getPaymentStatusLabel(status)).toMatch(/^[A-ZÀ-Ú]/)
        expect(getPaymentStatusLabel('REFUND_FAILED')).toBe('Estorno pendente')
    })

    it('o prazo do Pix aparece em mm:ss, sem passar de zero', () => {
        expect(formatRemaining(30 * 60_000)).toBe('30:00')
        expect(formatRemaining(61_500)).toBe('01:02')
        expect(formatRemaining(0)).toBe('00:00')
        expect(formatRemaining(-5_000)).toBe('00:00')
    })
})

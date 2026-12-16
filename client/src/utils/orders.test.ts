import { describe, expect, it } from 'vitest'
import type { OrderStatus } from '../types'
import {
    ORDER_STATUSES,
    canCustomerCancel,
    countUnits,
    formatOrderId,
    getStatusLabel,
    isFinalStatus,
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
    })
})

import { describe, expect, it } from 'vitest'
import { deliveryText, minOrderText } from './stores'

describe('textos de entrega da loja', () => {
    it('mostra a taxa e quando fica grátis', () => {
        expect(
            deliveryText({
                deliveryFee: 4.99,
                freeDeliveryAbove: 60,
                minOrder: 0,
            })
        ).toBe('Entrega R$ 4,99 · grátis acima de R$ 60,00')
        expect(
            deliveryText({
                deliveryFee: 3.5,
                freeDeliveryAbove: null,
                minOrder: 0,
            })
        ).toBe('Entrega R$ 3,50')
        expect(
            deliveryText({ deliveryFee: 0, freeDeliveryAbove: 60, minOrder: 0 })
        ).toBe('Entrega grátis')
    })

    it('o pedido mínimo só aparece quando existe', () => {
        expect(
            minOrderText({
                deliveryFee: 0,
                freeDeliveryAbove: null,
                minOrder: 20,
            })
        ).toBe('Pedido mínimo R$ 20,00')
        expect(
            minOrderText({
                deliveryFee: 0,
                freeDeliveryAbove: null,
                minOrder: 0,
            })
        ).toBeNull()
    })
})

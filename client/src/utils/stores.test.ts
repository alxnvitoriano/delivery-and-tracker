import { describe, expect, it } from 'vitest'
import { deliveryText, minOrderText, phoneLinks } from './stores'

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

describe('links do telefone da loja', () => {
    it('celular com DDD ganha o código do Brasil', () => {
        expect(phoneLinks('(73) 99999-0000')).toEqual({
            call: 'tel:+5573999990000',
            whatsapp: 'https://wa.me/5573999990000',
        })
    })

    it('número já com o código do país fica como está', () => {
        expect(phoneLinks('+55 73 3333-0000')?.whatsapp).toBe(
            'https://wa.me/557333330000'
        )
    })

    it('sem telefone ou incompleto, nenhum link', () => {
        expect(phoneLinks('')).toBeNull()
        expect(phoneLinks('9999-0000')).toBeNull()
    })
})

import { describe, expect, it } from 'vitest'
import {
    DELIVERY_FEE,
    FREE_DELIVERY_THRESHOLD,
    formatPrice,
    getDeliveryFee,
    parsePrice,
} from './pricing'
import { formatRating } from './rating'

describe('formatPrice', () => {
    it('usa vírgula nos centavos e ponto no milhar', () => {
        expect(formatPrice(90)).toBe('R$ 90,00')
        expect(formatPrice(4.99)).toBe('R$ 4,99')
        expect(formatPrice(1234.5)).toBe('R$ 1.234,50')
        expect(formatPrice(1_000_000)).toBe('R$ 1.000.000,00')
    })

    it('arredonda para dois centavos', () => {
        expect(formatPrice(0.1 + 0.2)).toBe('R$ 0,30')
        expect(formatPrice(2.005)).toMatch(/^R\$ 2,0[01]$/)
    })
})

describe('getDeliveryFee', () => {
    it('cobra o frete até o limite e libera acima dele', () => {
        expect(getDeliveryFee(10)).toBe(DELIVERY_FEE)
        expect(getDeliveryFee(FREE_DELIVERY_THRESHOLD)).toBe(DELIVERY_FEE)
        expect(getDeliveryFee(FREE_DELIVERY_THRESHOLD + 0.01)).toBe(0)
    })
})

describe('parsePrice', () => {
    it('aceita ponto ou vírgula nos centavos e ponto no milhar', () => {
        expect(parsePrice('100')).toBe(100)
        expect(parsePrice('100.50')).toBe(100.5)
        expect(parsePrice('100,50')).toBe(100.5)
        expect(parsePrice('1.000,50')).toBe(1000.5)
    })

    it('devolve NaN para texto que não é valor', () => {
        expect(parsePrice('abc')).toBeNaN()
    })
})

describe('formatRating', () => {
    it('mostra uma casa com vírgula', () => {
        expect(formatRating(4.5)).toBe('4,5')
        expect(formatRating(5)).toBe('5,0')
        expect(formatRating(4.25)).toMatch(/^4,[23]$/)
    })
})

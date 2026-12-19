import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deliveryFeeFor, formatReais } from '../src/utils/pricing.js'

describe('formatReais', () => {
    it('usa vírgula nos centavos e ponto no milhar, como o front', () => {
        assert.equal(formatReais(1879), '18,79')
        assert.equal(formatReais(500), '5,00')
        assert.equal(formatReais(123456), '1.234,56')
        assert.equal(formatReais(100000000), '1.000.000,00')
    })
})

describe('deliveryFeeFor', () => {
    const pricing = { deliveryFeeCents: 499, freeDeliveryAboveCents: 6000 }

    it('cobra o frete até o limite e libera acima dele', () => {
        assert.equal(deliveryFeeFor(1000, pricing), 499)
        assert.equal(deliveryFeeFor(6000, pricing), 499)
        assert.equal(deliveryFeeFor(6001, pricing), 0)
    })

    it('sem limite de frete grátis, sempre cobra a taxa da loja', () => {
        const noFreeDelivery = { deliveryFeeCents: 700, freeDeliveryAboveCents: null }
        assert.equal(deliveryFeeFor(100_000, noFreeDelivery), 700)
    })
})

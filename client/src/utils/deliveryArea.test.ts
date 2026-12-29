import { describe, expect, it } from 'vitest'
import { deliveryAreaErrors, isDeliverable } from './deliveryArea'

const casa = { city: 'Mucuri', state: 'BA', lat: -18.0864, lng: -39.5512 }

describe('área de entrega', () => {
    it('aceita a cidade de Mucuri, com ou sem o ponto no mapa', () => {
        expect(isDeliverable(casa)).toBe(true)
        expect(isDeliverable({ ...casa, city: ' mucurí ' })).toBe(true)
        expect(isDeliverable({ ...casa, lat: null, lng: null })).toBe(true)
    })

    it('recusa outra cidade e outro estado', () => {
        expect(deliveryAreaErrors({ ...casa, city: 'Nova Viçosa' }).city).toBe(
            'Por enquanto, entregamos só na cidade de Mucuri/BA.'
        )
        expect(isDeliverable({ ...casa, state: 'ES' })).toBe(false)
    })

    it('recusa o ponto longe da cidade, mesmo com "Mucuri" escrito', () => {
        const longe = { ...casa, lat: -18.0, lng: -39.86 }
        expect(deliveryAreaErrors(longe).lat).toMatch(/fora da área/)
    })
})

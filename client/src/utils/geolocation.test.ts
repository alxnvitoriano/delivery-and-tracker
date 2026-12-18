import { describe, expect, it } from 'vitest'
import {
    distanceMeters,
    formatDistance,
    formatDuration,
    navigationLinks,
} from './geolocation'

describe('distanceMeters', () => {
    it('mede em linha reta', () => {
        // centro de Mucuri até o de Porto Seguro: uns 190 km
        const km =
            distanceMeters(
                { lat: -18.0865, lng: -39.5513 },
                { lat: -16.4497, lng: -39.0647 }
            ) / 1000
        expect(km).toBeGreaterThan(180)
        expect(km).toBeLessThan(195)
        expect(
            distanceMeters({ lat: -18, lng: -39 }, { lat: -18, lng: -39 })
        ).toBe(0)
    })
})

describe('formatDistance', () => {
    it('metros até 1 km, depois km com uma casa', () => {
        expect(formatDistance(4)).toBe('10 m')
        expect(formatDistance(347)).toBe('350 m')
        expect(formatDistance(3655)).toBe('3,7 km')
        expect(formatDistance(12000)).toBe('12 km')
    })
})

describe('formatDuration', () => {
    it('minutos, com pelo menos 1, e horas acima de 60', () => {
        expect(formatDuration(20)).toBe('1 min')
        expect(formatDuration(424)).toBe('7 min')
        expect(formatDuration(3600)).toBe('1 h')
        expect(formatDuration(5400)).toBe('1 h 30 min')
    })
})

describe('navigationLinks', () => {
    it('com o ponto, vai direto à porta', () => {
        expect(navigationLinks({ lat: -18.0801, lng: -39.5602 }, '')).toEqual({
            google: 'https://www.google.com/maps/dir/?api=1&destination=-18.0801,-39.5602&travelmode=driving',
            waze: 'https://waze.com/ul?ll=-18.0801,-39.5602&navigate=yes',
        })
    })

    it('sem o ponto, busca pelo texto do endereço', () => {
        const links = navigationLinks(null, 'Rua Velha, 10, Mucuri - BA')
        expect(links.google).toContain(
            'destination=Rua%20Velha%2C%2010%2C%20Mucuri%20-%20BA'
        )
        expect(links.waze).toBe(
            'https://waze.com/ul?q=Rua%20Velha%2C%2010%2C%20Mucuri%20-%20BA&navigate=yes'
        )
    })
})

import { describe, expect, it } from 'vitest'
import {
    composeAddress,
    EMPTY_LOCATION,
    locationErrorsFromApi,
    parseAddress,
    validateLocation,
    type LocationDraft,
} from './address'

const casa: LocationDraft = {
    zip: '45930-000',
    street: 'Rua Severino Vieira',
    number: '45',
    complement: '',
    district: 'Centro',
    city: 'Mucuri',
    state: 'BA',
    lat: -18.0801,
    lng: -39.5602,
}

describe('composeAddress', () => {
    it('junta rua, número, complemento e bairro numa linha', () => {
        expect(composeAddress(casa)).toBe('Rua Severino Vieira, 45, Centro')
        expect(composeAddress({ ...casa, complement: ' Apto  2 ' })).toBe(
            'Rua Severino Vieira, 45 - Apto 2, Centro'
        )
    })

    it('sem número vira s/n', () => {
        expect(composeAddress({ ...casa, number: '  ' })).toBe(
            'Rua Severino Vieira, s/n, Centro'
        )
    })
})

describe('parseAddress', () => {
    it('desfaz o que composeAddress monta', () => {
        for (const draft of [
            casa,
            { ...casa, complement: 'Apto 2' },
            { ...casa, number: '' },
            { ...casa, number: '12A', district: 'Vila Nova, Itabatã' },
        ]) {
            const parsed = parseAddress(composeAddress(draft))
            expect(parsed).toEqual({
                street: draft.street,
                number: draft.number,
                complement: draft.complement,
                district: draft.district,
            })
        }
    })

    it('endereço antigo em outro formato fica inteiro na rua', () => {
        expect(parseAddress('Rua das Flores 120 Centro')).toEqual({
            street: 'Rua das Flores 120 Centro',
            number: '',
            complement: '',
            district: '',
        })
        expect(parseAddress('Rua das Flores, perto da praça')).toEqual({
            street: 'Rua das Flores, perto da praça',
            number: '',
            complement: '',
            district: '',
        })
    })
})

describe('validateLocation', () => {
    it('endereço completo com ponto passa', () => {
        expect(validateLocation(casa)).toEqual({})
    })

    it('exige CEP, rua, bairro, cidade, estado e o ponto no mapa', () => {
        expect(validateLocation(EMPTY_LOCATION)).toEqual({
            zip: 'O CEP tem 8 dígitos.',
            street: 'Informe a rua.',
            district: 'Informe o bairro.',
            city: 'Informe a cidade.',
            state: 'Escolha o estado.',
            lat: 'Marque no mapa o ponto exato da entrega.',
        })
    })

    it('recusa a linha maior que a da API', () => {
        const errors = validateLocation({
            ...casa,
            complement: 'x'.repeat(190),
        })
        expect(errors.street).toMatch(/longo demais/)
    })
})

describe('locationErrorsFromApi', () => {
    it('leva os erros da API para os campos do formulário', () => {
        expect(
            locationErrorsFromApi({
                address: 'Muito curto.',
                zip: 'CEP inválido.',
                lng: 'Confirme o ponto do endereço no mapa.',
                label: 'outro formulário',
            })
        ).toEqual({
            street: 'Muito curto.',
            zip: 'CEP inválido.',
            lat: 'Confirme o ponto do endereço no mapa.',
        })
    })
})

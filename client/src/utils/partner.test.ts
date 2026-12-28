import { describe, expect, it } from 'vitest'
import type { User } from '../types'
import {
    EMPTY_PARTNER_FORM,
    formatCnh,
    formatCpf,
    formatPlate,
    needsLicense,
    partnerFormOf,
    partnerInviteUrl,
    toRegistration,
} from './partner'

// CPF fictício com dígitos válidos, usado só nos testes
const CPF = '52998224725'

describe('formatação dos documentos', () => {
    it('formata o CPF enquanto a pessoa digita e ignora o que passa', () => {
        expect(formatCpf('529')).toBe('529')
        expect(formatCpf('5299')).toBe('529.9')
        expect(formatCpf('5299822')).toBe('529.982.2')
        expect(formatCpf(CPF)).toBe('529.982.247-25')
        expect(formatCpf('529.982.247-2599')).toBe('529.982.247-25')
        expect(formatCpf('abc')).toBe('')
    })

    it('CNH só com números; placa em maiúsculas e sem hífen', () => {
        expect(formatCnh('123 456 789-001')).toBe('12345678900')
        expect(formatPlate('abc-1d23')).toBe('ABC1D23')
        expect(formatPlate('abc 12345')).toBe('ABC1234')
    })
})

describe('dados do cadastro', () => {
    const form = {
        ...EMPTY_PARTNER_FORM,
        name: '  João Moto ',
        phone: ' (73) 98888-0000 ',
        cpf: formatCpf(CPF),
        cnh: '12345678900',
        plate: 'ABC1D23',
    }

    it('veículo com motor manda CNH e placa', () => {
        expect(needsLicense('bike')).toBe(true)
        expect(toRegistration(form)).toEqual({
            name: 'João Moto',
            phone: '(73) 98888-0000',
            vehicleType: 'bike',
            cpf: '529.982.247-25',
            cnh: '12345678900',
            plate: 'ABC1D23',
        })
    })

    it('bicicleta não manda o que ficou digitado de CNH e placa', () => {
        expect(needsLicense('bicycle')).toBe(false)
        const sent = toRegistration({ ...form, vehicleType: 'bicycle' })
        expect(Object.keys(sent)).toEqual([
            'name',
            'phone',
            'vehicleType',
            'cpf',
        ])
    })

    it('a correção começa com o que está guardado; sem documentos, vazia', () => {
        const partner = (cpf: string | null) =>
            ({
                name: 'João',
                phone: '73988880000',
                deliveryPartner: {
                    vehicleType: 'car',
                    cpf,
                    cnh: null,
                    plate: null,
                },
            }) as User
        expect(partnerFormOf(partner(CPF))).toEqual({
            name: 'João',
            phone: '73988880000',
            vehicleType: 'car',
            cpf: '529.982.247-25',
            cnh: '',
            plate: '',
        })
        expect(partnerFormOf(partner(null)).cpf).toBe('')
    })
})

it('o convite leva a loja no link', () => {
    expect(partnerInviteUrl('https://app.teste', 'del-lanches')).toBe(
        'https://app.teste/cadastrar-entregador?loja=del-lanches'
    )
})

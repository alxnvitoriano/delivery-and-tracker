import { describe, expect, it } from 'vitest'
import type { OptionGroup } from '../types'
import {
    canChooseOptions,
    cartLineKey,
    choiceRule,
    displayPrice,
    missingChoice,
    toggleOption,
    unitPrice,
} from './productOptions'

const group = (
    id: string,
    [minChoices, maxChoices]: [number, number],
    prices: number[],
    unavailable: number[] = []
): OptionGroup => ({
    id,
    name: `Grupo ${id}`,
    minChoices,
    maxChoices,
    options: prices.map((price, i) => ({
        id: `${id}${i}`,
        name: `Opção ${id}${i}`,
        price,
        isAvailable: !unavailable.includes(i),
    })),
})

const priceOf = (...optionGroups: OptionGroup[]) =>
    displayPrice({ price: 10, originalPrice: 12, optionGroups })

describe('chave do item', () => {
    it('é o produto e as opções, em qualquer ordem', () => {
        expect(cartLineKey('p1', [])).toBe('p1')
        expect(cartLineKey('p1', [{ id: 'b' }, { id: 'a' }])).toBe('p1:a,b')
    })
})

describe('preço', () => {
    it('soma em centavos, sem sobras de ponto flutuante', () => {
        expect(unitPrice(0.1, [{ price: 0.2 }])).toBe(0.3)
    })

    it('sem grupo obrigatório, é o do produto', () => {
        expect(priceOf(group('a', [0, 2], [3, 5]))).toEqual({
            price: 10,
            originalPrice: 12,
            startsAt: false,
        })
    })

    it('o obrigatório soma a escolha mais barata que não está em falta', () => {
        expect(priceOf(group('a', [1, 1], [2, 5, 8], [0]))).toEqual({
            price: 15,
            originalPrice: 17,
            startsAt: true,
        })
    })

    it('"a partir de" só quando a escolha muda o valor', () => {
        expect(priceOf(group('a', [1, 1], [0, 0])).startsAt).toBe(false)
        expect(priceOf(group('a', [2, 2], [3, 3]))).toMatchObject({
            price: 16,
            startsAt: false,
        })
        // pode escolher mais uma, e ela custa
        expect(priceOf(group('a', [1, 2], [3, 3])).startsAt).toBe(true)
    })
})

describe('regras de escolha', () => {
    it.each([
        [0, 3, 'Opcional · até 3'],
        [1, 1, 'Obrigatório · escolha 1'],
        [1, 3, 'Obrigatório · de 1 a 3'],
    ])('de %i a %i: %s', (minChoices, maxChoices, text) => {
        expect(choiceRule({ minChoices, maxChoices })).toBe(text)
    })

    it('aponta o primeiro grupo em que falta escolher', () => {
        const groups = [
            group('a', [1, 1], [0, 0]),
            group('b', [2, 3], [0, 0, 0]),
            group('c', [0, 1], [0]),
        ]
        expect(missingChoice(groups, [])?.message).toBe('Grupo a: escolha 1.')
        expect(missingChoice(groups, ['a0', 'b1'])).toEqual({
            groupId: 'b',
            message: 'Grupo b: escolha ao menos 2.',
        })
        expect(missingChoice(groups, ['a0', 'b1', 'b2'])).toBeNull()
    })

    it('na escolha única troca só dentro do grupo; a opcional pode sair', () => {
        const required = group('a', [1, 1], [0, 0])
        const optional = group('b', [0, 1], [0, 0])
        expect(
            toggleOption(required, ['a0', 'b0'], required.options[1])
        ).toEqual(['b0', 'a1'])
        expect(toggleOption(required, ['a1'], required.options[1])).toEqual([
            'a1',
        ])
        expect(toggleOption(optional, ['b0'], optional.options[1])).toEqual([
            'b1',
        ])
        expect(toggleOption(optional, ['b1'], optional.options[1])).toEqual([])
    })

    it('com opções de menos no obrigatório, não dá para montar o produto', () => {
        expect(canChooseOptions([group('a', [1, 1], [0, 0], [0])])).toBe(true)
        expect(canChooseOptions([group('a', [2, 2], [0, 0], [0])])).toBe(false)
        expect(canChooseOptions([group('a', [0, 1], [0], [0])])).toBe(true)
    })
})

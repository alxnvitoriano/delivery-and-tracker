import { randomUUID } from 'node:crypto'
import type { OptionData } from '../repositories/OptionGroupRepository.js'
import type { ProductOptionGroup } from '../repositories/ProductRepository.js'
import type { ChosenOption } from '../types/order.js'
import type { OptionInput } from '../validators/optionGroup.validator.js'

// Adicionais dos produtos: regras de escolha, preço e texto, num lugar só.

// Identifica um item do carrinho: o produto e os adicionais, em qualquer ordem.
// Sem adicionais é o próprio id do produto. O site monta a mesma chave para
// achar o aviso de cada item.
export const cartLineKey = (productId: string, optionIds: readonly string[]): string =>
    optionIds.length === 0 ? productId : `${productId}:${[...optionIds].sort().join(',')}`

// O que impede de pedir com estas opções; null quando a escolha vale
export function optionsProblem(groups: readonly ProductOptionGroup[], optionIds: readonly string[]): string | null {
    const known = new Map(groups.flatMap((group) => group.options.map((option) => [option.id, option])))
    for (const id of optionIds) {
        const option = known.get(id)
        if (!option) return 'Os adicionais deste produto mudaram. Escolha de novo.'
        if (!option.isAvailable) return `${option.name} está em falta.`
    }
    for (const { name, minChoices, maxChoices, options } of groups) {
        const count = options.filter((option) => optionIds.includes(option.id)).length
        if (count < minChoices) return `${name}: escolha ${minChoices === maxChoices ? '' : 'ao menos '}${minChoices}.`
        if (count > maxChoices) return `${name}: escolha no máximo ${maxChoices}.`
    }
    return null
}

// As opções escolhidas, na ordem em que aparecem no produto
export const chosenOptions = (groups: readonly ProductOptionGroup[], optionIds: readonly string[]): ChosenOption[] =>
    groups.flatMap((group) =>
        group.options
            .filter((option) => optionIds.includes(option.id))
            .map(({ id, name, priceCents }) => ({ id, groupName: group.name, name, priceCents }))
    )

interface PricedProduct {
    priceCents: number
    optionGroups: { options: { id: string; priceCents: number; isAvailable: boolean }[] }[]
}

// Preço de uma unidade como o catálogo está agora; null se o produto ou uma das
// opções saiu ou está em falta
export function currentUnitPrice(product: PricedProduct | undefined, chosen: readonly { id: string }[]): number | null {
    if (!product) return null
    const options = product.optionGroups.flatMap((group) => group.options)
    let total = product.priceCents
    for (const { id } of chosen) {
        const option = options.find((candidate) => candidate.id === id)
        if (!option?.isAvailable) return null
        total += option.priceCents
    }
    return total
}

// Ids das opções que a loja enviou. A que já existia no grupo mantém o id, e o
// carrinho de quem já tinha escolhido continua valendo; id repetido ou de outro
// grupo é trocado por um novo.
export function assignOptionIds(options: readonly OptionInput[], current: readonly { id: string }[] = []): OptionData[] {
    const known = new Set(current.map((option) => option.id))
    return options.map((option) => ({
        ...option,
        id: option.id !== undefined && known.delete(option.id) ? option.id : randomUUID(),
    }))
}

// Um texto por grupo, para os e-mails: "Complementos: Granola, Banana"
export function describeOptions(options: readonly { groupName: string; name: string }[]): string[] {
    const groups = new Map<string, string[]>()
    for (const { groupName, name } of options) groups.set(groupName, [...(groups.get(groupName) ?? []), name])
    return [...groups].map(([groupName, names]) => `${groupName}: ${names.join(', ')}`)
}

import type {
    CartItem,
    ChosenOption,
    ItemOption,
    Option,
    OptionGroup,
    Product,
} from '../types'

// Adicionais dos produtos: regras de escolha, preço e texto, num lugar só. As
// regras são as mesmas do server, que confere tudo de novo no pedido.

// Identifica um item do carrinho: o produto e os adicionais, em qualquer ordem.
// Sem adicionais é o próprio id do produto. A API usa a mesma chave nos avisos
// de cada item (ITEMS_UNAVAILABLE).
export const cartLineKey = (
    productId: string,
    options: readonly { id: string }[]
) =>
    options.length === 0
        ? productId
        : `${productId}:${options
              .map((option) => option.id)
              .sort()
              .join(',')}`

export const cartItemKey = ({ product, options }: CartItem) =>
    cartLineKey(product.id, options)

// a conta é em centavos: 0.1 + 0.2 não pode virar 0.30000000000000004
const toCents = (value: number) => Math.round(value * 100)

const sumCents = (options: readonly { price: number }[]) =>
    options.reduce((sum, option) => sum + toCents(option.price), 0)

// preço de uma unidade com os adicionais
export const unitPrice = (
    price: number,
    options: readonly { price: number }[]
) => (toCents(price) + sumCents(options)) / 100

export const itemPrice = ({ product, options }: CartItem) =>
    unitPrice(product.price, options)

// id do grupo na página do produto, para levar o cliente até o que falta
export const optionGroupElementId = (groupId: string) =>
    `option-group-${groupId}`

export const isRequired = (group: OptionGroup) => group.minChoices > 0

// "Obrigatório · escolha 1", "Opcional · até 3"
export const choiceRule = ({
    minChoices,
    maxChoices,
}: Pick<OptionGroup, 'minChoices' | 'maxChoices'>) => {
    if (minChoices === 0) return `Opcional · até ${maxChoices}`
    return minChoices === maxChoices
        ? `Obrigatório · escolha ${minChoices}`
        : `Obrigatório · de ${minChoices} a ${maxChoices}`
}

const availableOptions = (group: OptionGroup) =>
    group.options.filter((option) => option.isAvailable)

// Falta tanta opção num grupo obrigatório que não há como montar o produto
export const canChooseOptions = (groups: readonly OptionGroup[]) =>
    groups.every((group) => availableOptions(group).length >= group.minChoices)

// As opções escolhidas, na ordem em que aparecem no produto
export const chosenOptions = (
    groups: readonly OptionGroup[],
    optionIds: readonly string[]
): ChosenOption[] =>
    groups.flatMap((group) =>
        group.options
            .filter((option) => optionIds.includes(option.id))
            .map(({ id, name, price }) => ({
                id,
                groupName: group.name,
                name,
                price,
            }))
    )

// O primeiro grupo em que ainda falta escolher; null quando dá para pedir
export function missingChoice(
    groups: readonly OptionGroup[],
    optionIds: readonly string[]
): { groupId: string; message: string } | null {
    for (const { id, name, minChoices, maxChoices, options } of groups) {
        const count = options.filter((option) =>
            optionIds.includes(option.id)
        ).length
        if (count < minChoices) {
            const atLeast = minChoices === maxChoices ? '' : 'ao menos '
            return {
                groupId: id,
                message: `${name}: escolha ${atLeast}${minChoices}.`,
            }
        }
    }
    return null
}

// Marca ou desmarca uma opção. Num grupo de escolha única, a nova troca a
// anterior; no obrigatório, a única escolhida não sai sem outra no lugar.
export function toggleOption(
    group: OptionGroup,
    optionIds: readonly string[],
    option: Option
): string[] {
    if (optionIds.includes(option.id)) {
        return group.minChoices === 1 && group.maxChoices === 1
            ? [...optionIds]
            : optionIds.filter((id) => id !== option.id)
    }
    const kept =
        group.maxChoices === 1
            ? optionIds.filter(
                  (id) => !group.options.some((other) => other.id === id)
              )
            : optionIds
    return [...kept, option.id]
}

export interface DisplayPrice {
    price: number
    // preço "de"; null quando o produto não está em promoção
    originalPrice: number | null
    // true: "a partir de", o valor final depende do que o cliente escolher
    startsAt: boolean
}

// O preço para a vitrine. Um grupo obrigatório sempre soma alguma coisa: vale a
// escolha mais barata, para o cliente não ver um preço que não existe.
export function displayPrice({
    price,
    originalPrice,
    optionGroups,
}: Pick<Product, 'price' | 'originalPrice' | 'optionGroups'>): DisplayPrice {
    let startsAt = false
    const cheapest = optionGroups.filter(isRequired).flatMap((group) => {
        const available = availableOptions(group)
        // tudo em falta: a tela já diz que está indisponível
        const options = [...(available.length ? available : group.options)]
        options.sort((a, b) => a.price - b.price)
        const chosen = options.slice(0, group.minChoices)
        const highest = options[options.length - 1]?.price ?? 0
        if (
            highest > (chosen[0]?.price ?? 0) ||
            (group.maxChoices > group.minChoices && highest > 0)
        )
            startsAt = true
        return chosen
    })
    return {
        price: unitPrice(price, cheapest),
        originalPrice:
            originalPrice === null ? null : unitPrice(originalPrice, cheapest),
        startsAt,
    }
}

// As opções de um item agrupadas para mostrar, na ordem em que vieram
export function groupItemOptions(options: readonly ItemOption[]) {
    const groups = new Map<string, ItemOption[]>()
    for (const option of options) {
        groups.set(option.groupName, [
            ...(groups.get(option.groupName) ?? []),
            option,
        ])
    }
    return [...groups].map(([name, items]) => ({ name, items }))
}

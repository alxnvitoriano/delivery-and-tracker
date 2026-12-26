import type { ItemOption } from '../types'
import { formatPrice } from '../utils/pricing'
import { groupItemOptions } from '../utils/productOptions'

interface Props {
    options: ItemOption[]
    // quanto cada opção somou à unidade; quem só entrega não precisa
    showPrices?: boolean
    className?: string
}

// "(+ R$ 2,00)" com espaços que não quebram: o valor não se separa do R$
const extraPrice = (price: number) =>
    `(+ ${formatPrice(price)})`.replaceAll(' ', '\u00a0')

// Os adicionais de um item do carrinho ou do pedido, uma linha por grupo:
// "Complementos: Granola (+ R$ 2,00), Banana"
export default function ItemOptions({
    options,
    showPrices = false,
    className = 'text-app-text-light text-xs',
}: Props) {
    if (options.length === 0) return null
    return (
        <ul className={className}>
            {groupItemOptions(options).map(({ name, items }) => (
                <li
                    key={name}
                    className="break-words"
                >
                    {name}:{' '}
                    {items
                        .map((option) =>
                            showPrices && option.price > 0
                                ? `${option.name} ${extraPrice(option.price)}`
                                : option.name
                        )
                        .join(', ')}
                </li>
            ))}
        </ul>
    )
}

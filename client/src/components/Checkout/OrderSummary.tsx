import type { CartItem } from '../../types'
import {
    FREE_DELIVERY_THRESHOLD,
    formatPrice,
    getDeliveryFee,
} from '../../utils/pricing'
import QuoteAlert from './QuoteAlert'
import type { QuoteState } from './quote'

interface OrderSummaryProps {
    items: CartItem[]
    itemCount: number
    // soma do carrinho, já com os preços da última cotação
    cartTotal: number
    quoteState: QuoteState
}

const OrderSummary = ({
    items,
    itemCount,
    cartTotal,
    quoteState,
}: OrderSummaryProps) => {
    const { quote, problems } = quoteState
    // enquanto a cotação não chega, vale a estimativa do carrinho
    const subtotal = quote?.subtotal ?? cartTotal
    const deliveryFee = quote?.deliveryFee ?? getDeliveryFee(cartTotal)
    const total = quote?.total ?? subtotal + deliveryFee
    const freeAbove = quote?.freeDeliveryAbove ?? FREE_DELIVERY_THRESHOLD

    return (
        <aside className="h-fit rounded-2xl bg-white p-5 lg:sticky lg:top-24">
            <h2 className="text-app-green mb-4 text-base font-semibold">
                Resumo do pedido
            </h2>

            <ul className="max-h-72 space-y-3 overflow-y-auto pr-1">
                {items.map((item) => {
                    const problem = problems?.[item.product.id]
                    return (
                        <li
                            key={item.product.id}
                            className="flex items-center gap-3"
                        >
                            <img
                                src={item.product.image}
                                alt={item.product.name}
                                className="border-app-border size-12 shrink-0 rounded-lg border object-cover"
                            />
                            <div className="min-w-0 flex-1">
                                <p className="text-app-green truncate text-sm font-medium">
                                    {item.product.name}
                                </p>
                                <p className="text-app-text-light text-xs">
                                    {item.quantity} x{' '}
                                    {formatPrice(item.product.price)}
                                </p>
                                {problem && (
                                    <p className="text-app-error text-xs font-medium">
                                        {problem}
                                    </p>
                                )}
                            </div>
                            <span className="text-sm font-semibold">
                                {formatPrice(
                                    item.product.price * item.quantity
                                )}
                            </span>
                        </li>
                    )
                })}
            </ul>

            <div className="border-app-border mt-4 space-y-2 border-t pt-4 text-sm">
                <div className="flex justify-between">
                    <span className="text-app-text-light">
                        Subtotal ({itemCount}{' '}
                        {itemCount === 1 ? 'item' : 'itens'})
                    </span>
                    <span className="font-medium">{formatPrice(subtotal)}</span>
                </div>
                <div className="flex justify-between">
                    <span className="text-app-text-light">Entrega</span>
                    {deliveryFee === 0 ? (
                        <span className="text-app-success font-medium">
                            Grátis
                        </span>
                    ) : (
                        <span className="font-medium">
                            {formatPrice(deliveryFee)}
                        </span>
                    )}
                </div>
                {deliveryFee > 0 && (
                    <p className="text-app-text-light text-xs">
                        Entrega grátis para pedidos acima de{' '}
                        {formatPrice(freeAbove)}.
                    </p>
                )}
                <div className="border-app-border text-app-green flex justify-between border-t pt-3 text-base font-semibold">
                    <span>Total</span>
                    <span>{formatPrice(total)}</span>
                </div>
                <QuoteAlert quoteState={quoteState} />
            </div>
        </aside>
    )
}

export default OrderSummary

import type { CartItem, ShowcaseStore } from '../../types'
import { PLATFORM_FEE, deliveryFeeFor, formatPrice } from '../../utils/pricing'
import { cartItemKey, itemPrice } from '../../utils/productOptions'
import ItemOptions from '../ItemOptions'
import QuoteAlert from './QuoteAlert'
import type { QuoteState } from './quote'

interface OrderSummaryProps {
    items: CartItem[]
    itemCount: number
    // soma do carrinho, já com os preços da última cotação
    cartTotal: number
    quoteState: QuoteState
    // a loja do carrinho: as regras de entrega enquanto a cotação não chega
    store?: ShowcaseStore
}

const OrderSummary = ({
    items,
    itemCount,
    cartTotal,
    quoteState,
    store,
}: OrderSummaryProps) => {
    const { quote, problems } = quoteState
    // enquanto a cotação não chega, vale a estimativa com as regras da loja
    const subtotal = quote?.subtotal ?? cartTotal
    const deliveryFee =
        quote?.deliveryFee ?? (store ? deliveryFeeFor(cartTotal, store) : null)
    const platformFee = quote?.platformFee ?? PLATFORM_FEE
    const total = quote?.total ?? subtotal + (deliveryFee ?? 0) + platformFee
    const freeAbove = quote ? quote.freeDeliveryAbove : store?.freeDeliveryAbove
    const storeName = quote?.store.name ?? store?.name

    return (
        <aside className="h-fit rounded-2xl bg-white p-5 lg:sticky lg:top-24">
            <div className="mb-4">
                <h2 className="text-app-green text-base font-semibold">
                    Resumo do pedido
                </h2>
                {storeName && (
                    <p className="text-app-text-light mt-0.5 text-xs">
                        em {storeName}
                    </p>
                )}
            </div>

            <ul className="max-h-72 space-y-3 overflow-y-auto pr-1">
                {items.map((item) => {
                    const key = cartItemKey(item)
                    const problem = problems?.[key]
                    return (
                        <li
                            key={key}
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
                                <ItemOptions options={item.options} />
                                <p className="text-app-text-light text-xs">
                                    {item.quantity} x{' '}
                                    {formatPrice(itemPrice(item))}
                                </p>
                                {problem && (
                                    <p className="text-app-error text-xs font-medium">
                                        {problem}
                                    </p>
                                )}
                            </div>
                            <span className="text-sm font-semibold">
                                {formatPrice(itemPrice(item) * item.quantity)}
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
                    {deliveryFee === null ? (
                        <span className="font-medium">—</span>
                    ) : deliveryFee === 0 ? (
                        <span className="text-app-success font-medium">
                            Grátis
                        </span>
                    ) : (
                        <span className="font-medium">
                            {formatPrice(deliveryFee)}
                        </span>
                    )}
                </div>
                {freeAbove != null && deliveryFee !== 0 && (
                    <p className="text-app-text-light text-xs">
                        Entrega grátis para pedidos acima de{' '}
                        {formatPrice(freeAbove)}.
                    </p>
                )}
                <div className="flex justify-between">
                    <span className="text-app-text-light">Taxa de serviço</span>
                    <span className="font-medium">
                        {formatPrice(platformFee)}
                    </span>
                </div>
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

import {
    ArrowLeftIcon,
    Loader2Icon,
    MapPinIcon,
    PencilIcon,
    ShoppingBagIcon,
    WalletIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useCart } from '../../context/useCart'
import type {
    Address,
    CartItem,
    CheckoutStep,
    PaymentConfig,
    PaymentMethod,
} from '../../types'
import type { CardPaymentInput } from '../../services/orders'
import { formatZip } from '../../utils/address'
import { getPaymentLabel, isOnlinePayment } from '../../utils/orders'
import { formatPrice, parsePrice } from '../../utils/pricing'
import { cartItemKey, itemPrice } from '../../utils/productOptions'
import ItemOptions from '../ItemOptions'
import CardPaymentForm from './CardPaymentForm'
import QuoteAlert from './QuoteAlert'
import type { QuoteState } from './quote'

interface ReviewCardProps {
    title: string
    icon: ReactNode
    onEdit?: () => void
    editLabel?: string
    disabled?: boolean
    children: ReactNode
}

const ReviewCard = ({
    title,
    icon,
    onEdit,
    editLabel = 'Alterar',
    disabled,
    children,
}: ReviewCardProps) => (
    <div className="rounded-2xl bg-white p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-app-green flex items-center gap-2 text-sm font-semibold">
                {icon}
                {title}
            </h3>
            {onEdit && (
                <button
                    type="button"
                    onClick={onEdit}
                    disabled={disabled}
                    className="text-app-orange hover:text-app-orange-dark flex items-center gap-1 text-xs font-semibold disabled:opacity-50"
                >
                    <PencilIcon className="size-3" />
                    {editLabel}
                </button>
            )}
        </div>
        {children}
    </div>
)

interface ReviewStepProps {
    items: CartItem[]
    itemCount: number
    address: Address
    paymentMethod: PaymentMethod
    // "troco para", como o cliente digitou; vazio sem troco
    changeFor: string
    quoteState: QuoteState
    placingOrder: boolean
    onEdit: (step: CheckoutStep) => void
    onConfirm: () => void
    // cartão de crédito online
    onlinePayments: PaymentConfig | null
    payerEmail: string
    // muda a cada cartão recusado, para montar o formulário de novo
    cardFormKey: number
    // motivo da última recusa do cartão
    cardError: string | null
    onPayWithCard: (card: CardPaymentInput) => Promise<void>
}

const ReviewStep = ({
    items,
    itemCount,
    address,
    paymentMethod,
    changeFor,
    quoteState,
    placingOrder,
    onEdit,
    onConfirm,
    onlinePayments,
    payerEmail,
    cardFormKey,
    cardError,
    onPayWithCard,
}: ReviewStepProps) => {
    const { setIsCartOpen } = useCart()
    const { quote, problems } = quoteState
    const changeValue = changeFor ? parsePrice(changeFor) : 0

    const online = isOnlinePayment(paymentMethod)
    const cardForm =
        paymentMethod === 'CARD_ONLINE' && onlinePayments?.publicKey && quote
            ? onlinePayments
            : null

    const paymentDetail = () => {
        if (paymentMethod === 'PIX')
            return 'O QR Code aparece depois de confirmar. A loja recebe o pedido quando o Pix for pago.'
        if (paymentMethod === 'CARD_ONLINE')
            return 'Crédito, cobrado agora. A loja recebe o pedido quando o pagamento for aprovado.'
        if (paymentMethod === 'CARD_ON_DELIVERY')
            return 'Débito ou crédito na maquininha, na entrega.'
        if (!quote || changeValue <= 0) return 'Sem necessidade de troco.'
        return `Troco para ${formatPrice(changeValue)} (levar ${formatPrice(changeValue - quote.total)} de troco)`
    }

    return (
        <div className="animate-fade-in grid gap-6 lg:grid-cols-3">
            {/* ITENS DO PEDIDO */}
            <section className="h-fit rounded-2xl bg-white p-6 lg:col-span-2">
                <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 className="text-app-green flex items-center gap-2 text-lg font-semibold">
                        <ShoppingBagIcon className="size-5" />
                        Itens do pedido ({itemCount})
                    </h2>
                    <button
                        type="button"
                        onClick={() => setIsCartOpen(true)}
                        disabled={placingOrder}
                        className="text-app-orange hover:text-app-orange-dark flex items-center gap-1 text-xs font-semibold disabled:opacity-50"
                    >
                        <PencilIcon className="size-3" />
                        Editar carrinho
                    </button>
                </div>

                <ul className="divide-app-border divide-y">
                    {items.map((item) => {
                        const key = cartItemKey(item)
                        const problem = problems?.[key]
                        return (
                            <li
                                key={key}
                                className="flex items-center gap-4 py-4 first:pt-0 last:pb-0"
                            >
                                <img
                                    src={item.product.image}
                                    alt={item.product.name}
                                    className="border-app-border size-16 shrink-0 rounded-xl border object-cover sm:size-20"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="text-app-green text-sm font-semibold sm:text-base">
                                        {item.product.name}
                                    </p>
                                    <p className="text-app-text-light text-xs">
                                        {item.product.unit}
                                    </p>
                                    <ItemOptions
                                        options={item.options}
                                        showPrices
                                    />
                                    <p className="text-app-text-light mt-1 text-sm">
                                        {item.quantity} x{' '}
                                        {formatPrice(itemPrice(item))}
                                    </p>
                                    {problem && (
                                        <p className="text-app-error mt-1 text-xs font-semibold">
                                            {problem}
                                        </p>
                                    )}
                                </div>
                                <span className="text-app-green text-sm font-semibold sm:text-base">
                                    {formatPrice(
                                        itemPrice(item) * item.quantity
                                    )}
                                </span>
                            </li>
                        )
                    })}
                </ul>
            </section>

            {/* ENTREGA, PAGAMENTO E TOTAIS */}
            <div className="space-y-5">
                <ReviewCard
                    title="Endereço de entrega"
                    icon={<MapPinIcon className="size-4" />}
                    onEdit={() => onEdit('address')}
                    disabled={placingOrder}
                >
                    <p className="text-app-text-light text-sm leading-relaxed">
                        <span className="text-app-green font-medium">
                            {address.label}
                        </span>
                        <br />
                        {address.address}
                        <br />
                        {address.city} - {address.state}
                        <br />
                        CEP {formatZip(address.zip)}
                    </p>
                </ReviewCard>

                <ReviewCard
                    title={online ? 'Pagamento online' : 'Pagamento na entrega'}
                    icon={<WalletIcon className="size-4" />}
                    onEdit={() => onEdit('payment')}
                    disabled={placingOrder}
                >
                    <p className="text-app-green text-sm font-medium">
                        {getPaymentLabel(paymentMethod)}
                    </p>
                    <p className="text-app-text-light text-sm">
                        {paymentDetail()}
                    </p>
                </ReviewCard>

                <div className="rounded-2xl bg-white p-5">
                    <h3 className="text-app-green mb-3 text-sm font-semibold">
                        Resumo de valores
                    </h3>
                    {quote ? (
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-app-text-light">
                                    Subtotal ({itemCount}{' '}
                                    {itemCount === 1 ? 'item' : 'itens'})
                                </span>
                                <span className="font-medium">
                                    {formatPrice(quote.subtotal)}
                                </span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-app-text-light">
                                    Entrega
                                </span>
                                {quote.deliveryFee === 0 ? (
                                    <span className="text-app-success font-medium">
                                        Grátis
                                    </span>
                                ) : (
                                    <span className="font-medium">
                                        {formatPrice(quote.deliveryFee)}
                                    </span>
                                )}
                            </div>
                            <div className="flex justify-between">
                                <span className="text-app-text-light">
                                    Taxa de serviço
                                </span>
                                <span className="font-medium">
                                    {formatPrice(quote.platformFee)}
                                </span>
                            </div>
                            <div className="border-app-border text-app-green flex justify-between border-t pt-3 text-lg font-semibold">
                                <span>Total</span>
                                <span>{formatPrice(quote.total)}</span>
                            </div>
                        </div>
                    ) : (
                        <QuoteAlert quoteState={quoteState} />
                    )}

                    {cardForm && quote ? (
                        <div className="mt-5">
                            {cardError && (
                                <p
                                    role="alert"
                                    className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700"
                                >
                                    {cardError}
                                </p>
                            )}
                            <CardPaymentForm
                                key={cardFormKey}
                                publicKey={cardForm.publicKey ?? ''}
                                amount={quote.total}
                                maxInstallments={cardForm.cardMaxInstallments}
                                payerEmail={payerEmail}
                                onSubmit={onPayWithCard}
                            />
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={onConfirm}
                            disabled={
                                !quote ||
                                placingOrder ||
                                paymentMethod === 'CARD_ONLINE'
                            }
                            className="bg-app-orange hover:bg-app-orange-dark flex-center mt-5 w-full gap-2 rounded-xl py-3.5 font-semibold text-white transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {placingOrder ? (
                                <>
                                    <Loader2Icon className="size-4 animate-spin" />
                                    {paymentMethod === 'PIX'
                                        ? 'Gerando o Pix...'
                                        : 'Enviando pedido...'}
                                </>
                            ) : quote ? (
                                `${paymentMethod === 'PIX' ? 'Gerar Pix' : 'Confirmar pedido'} · ${formatPrice(quote.total)}`
                            ) : (
                                'Confirmar pedido'
                            )}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => onEdit('payment')}
                        disabled={placingOrder}
                        className="text-app-text-light hover:text-app-green flex-center mt-2 w-full gap-2 rounded-xl py-2.5 text-sm font-medium transition-colors disabled:opacity-50"
                    >
                        <ArrowLeftIcon className="size-4" />
                        Voltar para pagamento
                    </button>
                </div>
            </div>
        </div>
    )
}

export default ReviewStep

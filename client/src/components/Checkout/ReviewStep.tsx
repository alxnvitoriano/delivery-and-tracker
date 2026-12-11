import {
    ArrowLeftIcon,
    Loader2Icon,
    MapPinIcon,
    PencilIcon,
    ShoppingBagIcon,
    WalletIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useCart } from '../../context/CartContext'
import type {
    Address,
    CartItem,
    CheckoutStep,
    PaymentDetails,
} from '../../types'
import { getCardBrand, maskCardNumber } from '../../utils/card'
import { formatPrice, parsePrice } from '../../utils/pricing'
import { getPaymentLabel } from './paymentOptions'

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
    payment: PaymentDetails
    subtotal: number
    deliveryFee: number
    placingOrder: boolean
    onEdit: (step: CheckoutStep) => void
    onConfirm: () => void
}

const ReviewStep = ({
    items,
    itemCount,
    address,
    payment,
    subtotal,
    deliveryFee,
    placingOrder,
    onEdit,
    onConfirm,
}: ReviewStepProps) => {
    const { setIsCartOpen } = useCart()
    const total = subtotal + deliveryFee
    const changeFor = payment.changeFor ? parsePrice(payment.changeFor) : 0

    const paymentDetail = () => {
        switch (payment.method) {
            case 'pix':
                return 'O QR Code para pagamento é gerado após a confirmação.'
            case 'credit_card':
                return (
                    <>
                        {getCardBrand(payment.card.number)}{' '}
                        {maskCardNumber(payment.card.number)}
                        <br />
                        {payment.card.holder}
                    </>
                )
            case 'card_on_delivery':
                return 'Débito ou crédito na maquininha, na entrega.'
            case 'cash':
                return changeFor > total
                    ? `Troco para ${formatPrice(changeFor)} (levar ${formatPrice(changeFor - total)} de troco)`
                    : 'Sem necessidade de troco.'
            default:
                return null
        }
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
                    {items.map((item) => (
                        <li
                            key={item.product._id}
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
                                <p className="text-app-text-light mt-1 text-sm">
                                    {item.quantity} x{' '}
                                    {formatPrice(item.product.price)}
                                </p>
                            </div>
                            <span className="text-app-green text-sm font-semibold sm:text-base">
                                {formatPrice(
                                    item.product.price * item.quantity
                                )}
                            </span>
                        </li>
                    ))}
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
                        {address.address.trim()}
                        <br />
                        {address.city.trim()} - {address.state.trim()}
                        <br />
                        CEP {address.zip}
                    </p>
                </ReviewCard>

                <ReviewCard
                    title="Pagamento"
                    icon={<WalletIcon className="size-4" />}
                    onEdit={() => onEdit('payment')}
                    disabled={placingOrder}
                >
                    <p className="text-app-green text-sm font-medium">
                        {getPaymentLabel(payment.method)}
                    </p>
                    <p className="text-app-text-light text-sm">
                        {paymentDetail()}
                    </p>
                </ReviewCard>

                <div className="rounded-2xl bg-white p-5">
                    <h3 className="text-app-green mb-3 text-sm font-semibold">
                        Resumo de valores
                    </h3>
                    <div className="space-y-2 text-sm">
                        <div className="flex justify-between">
                            <span className="text-app-text-light">
                                Subtotal ({itemCount}{' '}
                                {itemCount === 1 ? 'item' : 'itens'})
                            </span>
                            <span className="font-medium">
                                {formatPrice(subtotal)}
                            </span>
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
                        <div className="border-app-border text-app-green flex justify-between border-t pt-3 text-lg font-semibold">
                            <span>Total</span>
                            <span>{formatPrice(total)}</span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={placingOrder}
                        className="bg-app-orange hover:bg-app-orange-dark flex-center mt-5 w-full gap-2 rounded-xl py-3.5 font-semibold text-white transition-colors active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
                    >
                        {placingOrder ? (
                            <>
                                <Loader2Icon className="size-4 animate-spin" />
                                Confirmando pedido...
                            </>
                        ) : (
                            `Confirmar pedido · ${formatPrice(total)}`
                        )}
                    </button>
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

import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeftIcon, ShoppingBagIcon } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { useCart } from '../context/useCart'
import type { CheckoutStep, Order, PaymentDetails } from '../types'
import { useRemoteData } from '../hooks/useRemoteData'
import { ApiError, errorMessage } from '../services/api'
import { listAddresses, type AddressChange } from '../services/addresses'
import {
    createOrder,
    quoteOrder,
    type CardPaymentInput,
} from '../services/orders'
import { getPaymentConfig } from '../services/payments'
import { PLATFORM_FEE, deliveryFeeFor, parsePrice } from '../utils/pricing'
import { isDeliverable } from '../utils/deliveryArea'
import { cartItemKey } from '../utils/productOptions'
import { useCartStore } from '../hooks/useCartStore'
import CheckoutStepper from '../components/Checkout/CheckoutStepper'
import AddressStep from '../components/Checkout/AddressStep'
import PaymentStep from '../components/Checkout/PaymentStep'
import ReviewStep from '../components/Checkout/ReviewStep'
import OrderSummary from '../components/Checkout/OrderSummary'
import { quoteProblems, type QuoteState } from '../components/Checkout/quote'

const INITIAL_PAYMENT: PaymentDetails = { method: null, changeFor: '' }

const successMessage = (order: Order) => {
    if (order.paymentMethod === 'PIX')
        return 'Pix gerado! Pague para a loja receber o pedido.'
    if (order.paymentMethod === 'CARD_ONLINE')
        return order.status === 'AWAITING_PAYMENT'
            ? 'Pagamento em análise. Avisamos aqui quando aprovar.'
            : 'Pagamento aprovado! Acompanhe a entrega por aqui.'
    return 'Pedido feito! Acompanhe a entrega por aqui.'
}

const Checkout = () => {
    const navigate = useNavigate()
    const location = useLocation()
    const { user } = useAuth()
    const { items, cartStore, cartTotal, cartCount, clearCart, syncWithQuote } =
        useCart()

    const [step, setStep] = useState<CheckoutStep>('address')
    // endereço escolhido; sem escolha, vale o padrão
    const [chosenAddressId, setChosenAddressId] = useState<string | null>(null)
    const [payment, setPayment] = useState<PaymentDetails>(INITIAL_PAYMENT)
    const [placingOrder, setPlacingOrder] = useState(false)
    // cartão recusado: o motivo e um formulário novo
    const [cardError, setCardError] = useState<string | null>(null)
    const [cardFormKey, setCardFormKey] = useState(0)

    const hasItems = items.length > 0
    // regras de entrega da loja, para a estimativa antes da cotação chegar
    const { store } = useCartStore(hasItems)

    // Cada loja recebe na própria conta, e a que não conectou nenhuma só aceita
    // pagamento na entrega. Sem resposta da API, também.
    const storeId = hasItems ? (cartStore?.id ?? null) : null
    const paymentConfig = useRemoteData(
        storeId === null ? null : `payment-config|${storeId}`,
        (signal) => getPaymentConfig(storeId ?? '', signal)
    )

    const addressList = useRemoteData(
        hasItems ? 'checkout-addresses' : null,
        listAddresses
    )
    const addresses = addressList.data
    // os de fora da área de entrega aparecem na lista, mas não podem ser escolhidos
    const deliverable = addresses?.filter(isDeliverable)
    const selectedAddress =
        deliverable?.find((addr) => addr.id === chosenAddressId) ??
        deliverable?.find((addr) => addr.isDefault) ??
        deliverable?.[0] ??
        null

    // A cotação depende só de quais produtos, com quais adicionais, e quantas
    // unidades. Ela atualiza os preços do carrinho, o que não muda a chave nem
    // pede outra cotação.
    const lines = items.map(({ product, options, quantity }) => ({
        productId: product.id,
        quantity,
        ...(options.length
            ? { optionIds: options.map((option) => option.id) }
            : {}),
    }))
    const cartKey = items
        .map((item) => `${cartItemKey(item)}x${item.quantity}`)
        .join('|')
    const quoteRequest = useRemoteData(
        hasItems ? `quote|${cartKey}` : null,
        async (signal) => {
            const quote = await quoteOrder(lines, signal)
            if (!signal.aborted) syncWithQuote(quote)
            return quote
        }
    )
    const quoteState: QuoteState = {
        quote: quoteRequest.data,
        loading: quoteRequest.loading,
        problems: quoteProblems(quoteRequest.error),
        error: quoteRequest.error,
        retry: quoteRequest.reload,
    }
    // enquanto a cotação não chega, vale a estimativa do carrinho
    const orderTotal =
        quoteRequest.data?.total ??
        cartTotal +
            (store ? deliveryFeeFor(cartTotal, store) : 0) +
            PLATFORM_FEE

    const goToStep = (next: CheckoutStep) => {
        setStep(next)
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    const handleBack = () => {
        // acesso direto à URL (sem página anterior no app): volta para os produtos
        if (location.key === 'default') navigate('/products')
        else navigate(-1)
    }

    const handleAddressSaved = (change: AddressChange) => {
        addressList.mutate(() => change.addresses)
        setChosenAddressId(change.address.id)
        goToStep('payment')
    }

    const handleOrderError = (error: unknown) => {
        // cartão recusado (o pedido foi cancelado) ou bloqueado por muitas recusas: o
        // motivo aparece junto do formulário, para trocar o cartão ou a forma de pagar
        if (
            error instanceof ApiError &&
            (error.code === 'PAYMENT_REJECTED' ||
                error.code === 'CARD_ATTEMPTS_EXCEEDED')
        ) {
            setCardError(error.message)
            return
        }
        toast.error(
            errorMessage(
                error,
                'Não foi possível fazer o pedido. Tente novamente.'
            )
        )
        if (!(error instanceof ApiError)) return
        // preço ou disponibilidade mudaram: a nova cotação mostra o que mudou
        if (
            error.code === 'PRICE_CHANGED' ||
            error.code === 'ITEMS_UNAVAILABLE'
        ) {
            quoteRequest.reload()
            return
        }
        if (error.code !== 'VALIDATION_ERROR') return
        if (error.details?.addressId) {
            // apagado em outra aba, ou fora da área de entrega
            addressList.reload()
            setChosenAddressId(null)
            goToStep('address')
        } else if (error.details?.changeFor || error.details?.paymentMethod) {
            // o pagamento online pode ter sido desligado
            if (error.details?.paymentMethod) paymentConfig.reload()
            goToStep('payment')
        }
    }

    const handlePlaceOrder = async (card?: CardPaymentInput) => {
        const quote = quoteRequest.data
        if (!selectedAddress || !payment.method || !quote) return
        setPlacingOrder(true)
        setCardError(null)
        try {
            const order = await createOrder({
                items: lines,
                addressId: selectedAddress.id,
                paymentMethod: payment.method,
                changeFor:
                    payment.method === 'CASH' && payment.changeFor
                        ? parsePrice(payment.changeFor)
                        : null,
                // se o total mudou desde a revisão, a API recusa
                expectedTotal: quote.total,
                ...(card ? { card } : {}),
            })
            toast.success(successMessage(order))
            clearCart()
            navigate(`/orders/${order.id}`, { replace: true })
            // a revisão termina lá embaixo; o QR Code do Pix fica no topo do pedido
            window.scrollTo(0, 0)
        } catch (error) {
            setPlacingOrder(false)
            handleOrderError(error)
            // o token do cartão vale uma vez: formulário novo
            if (card) setCardFormKey((key) => key + 1)
        }
    }

    return (
        <div className="bg-app-cream mb-20 min-h-screen">
            <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
                <button
                    type="button"
                    onClick={handleBack}
                    disabled={placingOrder}
                    className="text-app-text-light hover:text-app-green mb-6 flex items-center gap-2 text-sm transition-colors disabled:opacity-50"
                >
                    <ArrowLeftIcon className="size-4" />
                    Voltar
                </button>

                <h1 className="text-app-green mb-6 text-2xl font-semibold">
                    Finalizar pedido
                </h1>

                {!hasItems ? (
                    <div className="rounded-2xl bg-white px-4 py-16 text-center">
                        <ShoppingBagIcon className="text-app-border mx-auto mb-4 size-16" />
                        <h2 className="text-app-green mb-2 text-lg font-semibold">
                            Seu carrinho está vazio
                        </h2>
                        <p className="text-app-text-light mb-5 text-sm">
                            Adicione produtos ao carrinho para finalizar um
                            pedido.
                        </p>
                        <Link
                            to="/products"
                            className="bg-app-green hover:bg-app-green-light inline-flex rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors"
                        >
                            Ver produtos
                        </Link>
                    </div>
                ) : (
                    <>
                        <CheckoutStepper
                            currentStep={step}
                            onStepClick={goToStep}
                            disabled={placingOrder}
                        />

                        {step === 'review' &&
                        selectedAddress &&
                        payment.method ? (
                            <ReviewStep
                                items={items}
                                itemCount={cartCount}
                                address={selectedAddress}
                                paymentMethod={payment.method}
                                changeFor={payment.changeFor}
                                quoteState={quoteState}
                                placingOrder={placingOrder}
                                onEdit={(next) => {
                                    setCardError(null)
                                    goToStep(next)
                                }}
                                onConfirm={() => handlePlaceOrder()}
                                onlinePayments={paymentConfig.data ?? null}
                                payerEmail={user?.email ?? ''}
                                cardFormKey={cardFormKey}
                                cardError={cardError}
                                onPayWithCard={handlePlaceOrder}
                            />
                        ) : (
                            <div className="grid gap-6 lg:grid-cols-3">
                                <div className="lg:col-span-2">
                                    {step === 'payment' ? (
                                        <PaymentStep
                                            payment={payment}
                                            onChange={setPayment}
                                            orderTotal={orderTotal}
                                            onlinePayments={
                                                paymentConfig.data ?? null
                                            }
                                            onBack={() => goToStep('address')}
                                            onContinue={() =>
                                                goToStep('review')
                                            }
                                        />
                                    ) : (
                                        <AddressStep
                                            addresses={addresses}
                                            error={addressList.error}
                                            onRetry={addressList.reload}
                                            selectedAddressId={
                                                selectedAddress?.id ?? null
                                            }
                                            onSelect={setChosenAddressId}
                                            onSaved={handleAddressSaved}
                                            onContinue={() =>
                                                goToStep('payment')
                                            }
                                        />
                                    )}
                                </div>
                                <OrderSummary
                                    items={items}
                                    itemCount={cartCount}
                                    cartTotal={cartTotal}
                                    quoteState={quoteState}
                                    store={store}
                                />
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    )
}

export default Checkout

import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeftIcon, ShoppingBagIcon } from 'lucide-react'
import { useCart } from '../context/CartContext'
import { dummyAddressData } from '../assets/assets'
import type {
    Address,
    AddressFormData,
    CheckoutStep,
    PaymentDetails,
} from '../types'
import { getDeliveryFee } from '../utils/pricing'
import CheckoutStepper from '../components/Checkout/CheckoutStepper'
import AddressStep from '../components/Checkout/AddressStep'
import PaymentStep from '../components/Checkout/PaymentStep'
import ReviewStep from '../components/Checkout/ReviewStep'
import OrderSummary from '../components/Checkout/OrderSummary'

const INITIAL_PAYMENT: PaymentDetails = {
    method: null,
    card: { number: '', holder: '', expiry: '', cvv: '' },
    changeFor: '',
}

const getInitialAddressId = (addresses: Address[]) =>
    (addresses.find((addr) => addr.isDefault) ?? addresses[0])?._id ?? null

const Checkout = () => {
    const navigate = useNavigate()
    const location = useLocation()
    const { items, cartTotal, cartCount } = useCart()

    const [step, setStep] = useState<CheckoutStep>('address')
    const [addresses, setAddresses] = useState<Address[]>(dummyAddressData)
    const [selectedAddressId, setSelectedAddressId] = useState(() =>
        getInitialAddressId(dummyAddressData)
    )
    const [payment, setPayment] = useState<PaymentDetails>(INITIAL_PAYMENT)
    const [placingOrder, setPlacingOrder] = useState(false)

    const selectedAddress = addresses.find(
        (addr) => addr._id === selectedAddressId
    )
    const subtotal = cartTotal
    const deliveryFee = getDeliveryFee(subtotal)

    const goToStep = (next: CheckoutStep) => {
        setStep(next)
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    const handleBack = () => {
        // acesso direto à URL (sem página anterior no app): volta para os produtos
        if (location.key === 'default') navigate('/products')
        else navigate(-1)
    }

    const handleAddAddress = (data: AddressFormData) => {
        const newAddress: Address = {
            label: data.label.trim(),
            address: data.address.trim(),
            city: data.city.trim(),
            state: data.state.trim(),
            zip: data.zip.trim(),
            isDefault: data.isDefault || addresses.length === 0,
            _id: crypto.randomUUID(),
            // sem geocodificação no front, as coordenadas ficam zeradas
            lat: 0,
            lng: 0,
        }
        setAddresses((prev) => [
            ...(newAddress.isDefault
                ? prev.map((addr) => ({ ...addr, isDefault: false }))
                : prev),
            newAddress,
        ])
        setSelectedAddressId(newAddress._id)
        toast.success('Endereço adicionado!')
        goToStep('payment')
    }

    const handlePlaceOrder = async () => {
        setPlacingOrder(true)
        // a chamada à API de pedidos/pagamento entra aqui
        await new Promise((resolve) => setTimeout(resolve, 1000))
        toast.success('Pedido realizado com sucesso!')
        // a página de pedidos limpa o carrinho ao receber ?clearCart=true
        navigate('/orders?clearCart=true', { replace: true })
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

                {items.length === 0 ? (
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

                        {step === 'review' && selectedAddress ? (
                            <ReviewStep
                                items={items}
                                itemCount={cartCount}
                                address={selectedAddress}
                                payment={payment}
                                subtotal={subtotal}
                                deliveryFee={deliveryFee}
                                placingOrder={placingOrder}
                                onEdit={goToStep}
                                onConfirm={handlePlaceOrder}
                            />
                        ) : (
                            <div className="grid gap-6 lg:grid-cols-3">
                                <div className="lg:col-span-2">
                                    {step === 'payment' ? (
                                        <PaymentStep
                                            payment={payment}
                                            onChange={setPayment}
                                            orderTotal={subtotal + deliveryFee}
                                            onBack={() => goToStep('address')}
                                            onContinue={() =>
                                                goToStep('review')
                                            }
                                        />
                                    ) : (
                                        <AddressStep
                                            addresses={addresses}
                                            selectedAddressId={
                                                selectedAddressId
                                            }
                                            onSelect={setSelectedAddressId}
                                            onAddAddress={handleAddAddress}
                                            onContinue={() =>
                                                goToStep('payment')
                                            }
                                        />
                                    )}
                                </div>
                                <OrderSummary
                                    items={items}
                                    itemCount={cartCount}
                                    subtotal={subtotal}
                                    deliveryFee={deliveryFee}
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

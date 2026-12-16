import { useState, type InputHTMLAttributes } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from 'lucide-react'
import type { PaymentConfig, PaymentDetails, PaymentMethod } from '../../types'
import { isOnlinePayment } from '../../utils/orders'
import { formatPrice, parsePrice } from '../../utils/pricing'
import {
    DELIVERY_OPTIONS,
    MAX_CHANGE_FOR,
    ONLINE_OPTIONS,
    type PaymentOption,
} from './paymentOptions'

type PaymentErrors = Partial<Record<'method' | 'changeFor', string>>

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
    id: string
    label: string
    error?: string
    hint?: string
}

const Field = ({ id, label, error, hint, className, ...props }: FieldProps) => (
    <div className={className}>
        <label
            htmlFor={id}
            className="text-app-green mb-1.5 block text-sm font-medium"
        >
            {label}
        </label>
        <input
            id={id}
            aria-invalid={!!error}
            aria-describedby={error || hint ? `${id}-help` : undefined}
            className={`w-full rounded-xl border bg-white px-4 py-2.5 text-sm outline-none ${
                error
                    ? 'border-app-error'
                    : 'border-app-border focus:border-app-green'
            }`}
            {...props}
        />
        {(error || hint) && (
            <p
                id={`${id}-help`}
                className={`mt-1 text-xs ${error ? 'text-app-error' : 'text-app-text-light'}`}
            >
                {error ?? hint}
            </p>
        )}
    </div>
)

interface PaymentStepProps {
    payment: PaymentDetails
    onChange: (payment: PaymentDetails) => void
    // total da cotação (ou a estimativa do carrinho enquanto ela chega)
    orderTotal: number
    // pagamento online; null enquanto carrega ou se a API não respondeu
    onlinePayments: PaymentConfig | null
    onBack: () => void
    onContinue: () => void
}

const PaymentStep = ({
    payment,
    onChange,
    orderTotal,
    onlinePayments,
    onBack,
    onContinue,
}: PaymentStepProps) => {
    const onlineEnabled = onlinePayments?.enabled === true
    // os erros só aparecem depois da primeira tentativa de continuar
    const [submitted, setSubmitted] = useState(false)

    // as mesmas regras da API: troco só em dinheiro, acima do total
    const getErrors = (): PaymentErrors => {
        if (!payment.method) {
            return { method: 'Selecione uma forma de pagamento' }
        }
        if (isOnlinePayment(payment.method) && !onlineEnabled) {
            return { method: 'Pagamento online indisponível agora' }
        }
        if (payment.method === 'CASH' && payment.changeFor) {
            const changeFor = parsePrice(payment.changeFor)
            if (Number.isNaN(changeFor) || changeFor <= orderTotal) {
                return {
                    changeFor: `Informe um valor acima do total (${formatPrice(orderTotal)})`,
                }
            }
            if (changeFor > MAX_CHANGE_FOR) {
                return {
                    changeFor: `O troco vai até ${formatPrice(MAX_CHANGE_FOR)}`,
                }
            }
        }
        return {}
    }

    const errors = submitted ? getErrors() : {}

    const selectMethod = (method: PaymentMethod) => {
        setSubmitted(false)
        // troco só vale para dinheiro
        onChange({
            method,
            changeFor: method === 'CASH' ? payment.changeFor : '',
        })
    }

    const handleContinue = () => {
        setSubmitted(true)
        if (Object.keys(getErrors()).length === 0) onContinue()
    }

    const renderOption = (option: PaymentOption) => {
        const isSelected = payment.method === option.id
        const Icon = option.icon
        return (
            <label
                key={option.id}
                className={`has-[:focus-visible]:ring-app-green/30 relative flex cursor-pointer items-center gap-3 rounded-xl border-2 p-4 transition-colors has-[:focus-visible]:ring-2 ${
                    isSelected
                        ? 'border-app-green bg-app-cream/60'
                        : 'border-app-border hover:border-app-green-lighter'
                }`}
            >
                <input
                    type="radio"
                    name="payment-method"
                    className="sr-only"
                    checked={isSelected}
                    onChange={() => selectMethod(option.id)}
                />
                <span
                    className={`flex-center size-10 shrink-0 rounded-xl ${
                        isSelected
                            ? 'bg-app-green text-white'
                            : 'bg-app-cream text-app-green'
                    }`}
                >
                    <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                    <span className="text-app-green block text-sm font-semibold">
                        {option.label}
                    </span>
                    <span className="text-app-text-light block text-xs">
                        {option.description}
                    </span>
                </span>
                {isSelected && (
                    <CheckIcon className="text-app-green absolute top-3 right-3 size-4" />
                )}
            </label>
        )
    }

    // Mercado Pago desligado (sem credenciais) ou fora do ar
    const renderUnavailable = (option: PaymentOption) => {
        const Icon = option.icon
        return (
            <div
                key={option.id}
                aria-disabled="true"
                className="border-app-border relative flex cursor-not-allowed items-center gap-3 rounded-xl border-2 border-dashed p-4 opacity-60"
            >
                <span className="flex-center bg-app-cream text-app-text-light size-10 shrink-0 rounded-xl">
                    <Icon className="size-5" />
                </span>
                <span className="min-w-0">
                    <span className="text-app-text-light block text-sm font-semibold">
                        {option.label}
                    </span>
                    <span className="text-app-text-light block text-xs">
                        {option.description}
                    </span>
                </span>
                <span className="bg-app-cream text-app-text-light absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-semibold">
                    Indisponível
                </span>
            </div>
        )
    }

    const onlineGroup = (
        <div className={onlineEnabled ? 'mb-5' : 'mt-5'}>
            <p className="text-app-text-light mb-2 text-xs font-semibold tracking-wide uppercase">
                Pague agora
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
                {ONLINE_OPTIONS.map((option) =>
                    onlineEnabled
                        ? renderOption(option)
                        : renderUnavailable(option)
                )}
            </div>
        </div>
    )

    const deliveryGroup = (
        <div>
            <p className="text-app-text-light mb-2 text-xs font-semibold tracking-wide uppercase">
                Pague na entrega
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
                {DELIVERY_OPTIONS.map(renderOption)}
            </div>
        </div>
    )

    return (
        <section className="animate-fade-in rounded-2xl bg-white p-6">
            <div className="mb-5">
                <h2 className="text-app-green text-lg font-semibold">
                    Forma de pagamento
                </h2>
                <p className="text-app-text-light text-sm">
                    {onlineEnabled
                        ? 'Pague agora pelo Mercado Pago ou quando receber o pedido.'
                        : 'Você paga quando receber o pedido.'}
                </p>
            </div>

            <fieldset>
                <legend className="sr-only">Formas de pagamento</legend>
                {/* o que funciona vem primeiro: sem o Mercado Pago, a entrega */}
                {onlineEnabled ? (
                    <>
                        {onlineGroup}
                        {deliveryGroup}
                    </>
                ) : (
                    <>
                        {deliveryGroup}
                        {onlineGroup}
                    </>
                )}
                {errors.method && (
                    <p className="text-app-error mt-2 text-xs">
                        {errors.method}
                    </p>
                )}
            </fieldset>

            {payment.method === 'PIX' && (
                <div className="bg-app-cream text-app-text-light mt-5 rounded-xl p-4 text-sm">
                    Ao confirmar, mostramos o QR Code e o código copia e cola. O
                    Pix vale por {onlinePayments?.pixExpirationMinutes ?? 30}{' '}
                    minutos, e a loja recebe o pedido assim que ele for pago.
                </div>
            )}

            {payment.method === 'CARD_ONLINE' && (
                <div className="bg-app-cream text-app-text-light mt-5 rounded-xl p-4 text-sm">
                    Você informa o cartão na revisão do pedido, num formulário
                    seguro do Mercado Pago. Só cartão de crédito
                    {onlinePayments && onlinePayments.cardMaxInstallments > 1
                        ? `, em até ${onlinePayments.cardMaxInstallments}x.`
                        : ', à vista.'}
                </div>
            )}

            {payment.method === 'CARD_ON_DELIVERY' && (
                <div className="bg-app-cream text-app-text-light mt-5 rounded-xl p-4 text-sm">
                    O entregador levará a maquininha. Aceitamos cartões de
                    débito e crédito.
                </div>
            )}

            {payment.method === 'CASH' && (
                <div className="mt-5">
                    <Field
                        id="change-for"
                        label="Precisa de troco? Troco para quanto?"
                        inputMode="decimal"
                        placeholder="Ex: 100,00"
                        value={payment.changeFor}
                        onChange={(e) =>
                            onChange({
                                ...payment,
                                changeFor: e.target.value.replace(
                                    /[^\d,.]/g,
                                    ''
                                ),
                            })
                        }
                        error={errors.changeFor}
                        hint={`Total do pedido: ${formatPrice(orderTotal)}. Deixe em branco se não precisar de troco.`}
                    />
                </div>
            )}

            <div className="border-app-border mt-6 flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:justify-between">
                <button
                    type="button"
                    onClick={onBack}
                    className="text-app-text-light hover:text-app-green hover:bg-app-cream flex-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-colors"
                >
                    <ArrowLeftIcon className="size-4" />
                    Voltar para endereço
                </button>
                <button
                    type="button"
                    onClick={handleContinue}
                    className="bg-app-orange hover:bg-app-orange-dark flex-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-colors active:scale-[0.98]"
                >
                    Revisar pedido
                    <ArrowRightIcon className="size-4" />
                </button>
            </div>
        </section>
    )
}

export default PaymentStep

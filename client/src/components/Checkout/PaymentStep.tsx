import { useState, type InputHTMLAttributes } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from 'lucide-react'
import type { CardDetails, PaymentDetails, PaymentMethod } from '../../types'
import {
    formatCardNumber,
    formatExpiry,
    getCardBrand,
    onlyDigits,
    validateCard,
} from '../../utils/card'
import { formatPrice, parsePrice } from '../../utils/pricing'
import { PAYMENT_OPTIONS } from './paymentOptions'

type PaymentErrors = Partial<
    Record<keyof CardDetails | 'method' | 'changeFor', string>
>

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
    orderTotal: number
    onBack: () => void
    onContinue: () => void
}

const PaymentStep = ({
    payment,
    onChange,
    orderTotal,
    onBack,
    onContinue,
}: PaymentStepProps) => {
    // os erros só aparecem depois da primeira tentativa de continuar
    const [submitted, setSubmitted] = useState(false)

    const getErrors = (): PaymentErrors => {
        if (!payment.method) {
            return { method: 'Selecione uma forma de pagamento' }
        }
        if (payment.method === 'credit_card') {
            return validateCard(payment.card)
        }
        if (payment.method === 'cash' && payment.changeFor) {
            const changeFor = parsePrice(payment.changeFor)
            if (Number.isNaN(changeFor) || changeFor < orderTotal) {
                return {
                    changeFor: `Informe um valor igual ou maior que ${formatPrice(orderTotal)}`,
                }
            }
        }
        return {}
    }

    const errors = submitted ? getErrors() : {}

    const selectMethod = (method: PaymentMethod) => {
        setSubmitted(false)
        onChange({ ...payment, method })
    }

    const updateCard = (field: keyof CardDetails, value: string) => {
        onChange({ ...payment, card: { ...payment.card, [field]: value } })
    }

    const handleContinue = () => {
        setSubmitted(true)
        if (Object.keys(getErrors()).length === 0) onContinue()
    }

    const cardBrand = getCardBrand(payment.card.number)

    return (
        <section className="animate-fade-in rounded-2xl bg-white p-6">
            <div className="mb-5">
                <h2 className="text-app-green text-lg font-semibold">
                    Forma de pagamento
                </h2>
                <p className="text-app-text-light text-sm">
                    Escolha como você prefere pagar.
                </p>
            </div>

            <fieldset>
                <legend className="sr-only">Formas de pagamento</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                    {PAYMENT_OPTIONS.map((option) => {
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
                    })}
                </div>
                {errors.method && (
                    <p className="text-app-error mt-2 text-xs">
                        {errors.method}
                    </p>
                )}
            </fieldset>

            {/* detalhes de cada forma de pagamento */}
            {payment.method === 'pix' && (
                <div className="bg-app-cream text-app-text-light mt-5 rounded-xl p-4 text-sm">
                    Após confirmar o pedido, você recebe o QR Code e o código
                    Pix copia e cola. O pedido é liberado assim que o pagamento
                    for aprovado.
                </div>
            )}

            {payment.method === 'card_on_delivery' && (
                <div className="bg-app-cream text-app-text-light mt-5 rounded-xl p-4 text-sm">
                    O entregador levará a maquininha. Aceitamos cartões de
                    débito e crédito.
                </div>
            )}

            {payment.method === 'credit_card' && (
                <div className="mt-5 grid grid-cols-2 gap-4">
                    <Field
                        id="card-number"
                        label="Número do cartão"
                        className="col-span-2"
                        inputMode="numeric"
                        autoComplete="cc-number"
                        placeholder="0000 0000 0000 0000"
                        value={payment.card.number}
                        onChange={(e) =>
                            updateCard(
                                'number',
                                formatCardNumber(e.target.value)
                            )
                        }
                        error={errors.number}
                        hint={
                            onlyDigits(payment.card.number).length >= 2 &&
                            cardBrand !== 'Cartão'
                                ? `Bandeira: ${cardBrand}`
                                : undefined
                        }
                    />
                    <Field
                        id="card-holder"
                        label="Nome impresso no cartão"
                        className="col-span-2"
                        autoComplete="cc-name"
                        placeholder="Como está no cartão"
                        value={payment.card.holder}
                        onChange={(e) =>
                            updateCard('holder', e.target.value.toUpperCase())
                        }
                        error={errors.holder}
                    />
                    <Field
                        id="card-expiry"
                        label="Validade"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        placeholder="MM/AA"
                        value={payment.card.expiry}
                        onChange={(e) =>
                            updateCard('expiry', formatExpiry(e.target.value))
                        }
                        error={errors.expiry}
                    />
                    <Field
                        id="card-cvv"
                        label="CVV"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        placeholder={cardBrand === 'Amex' ? '0000' : '000'}
                        value={payment.card.cvv}
                        onChange={(e) =>
                            updateCard(
                                'cvv',
                                onlyDigits(e.target.value).slice(0, 4)
                            )
                        }
                        error={errors.cvv}
                    />
                </div>
            )}

            {payment.method === 'cash' && (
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

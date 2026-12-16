import { useEffect, useEffectEvent, useId, useState } from 'react'
import { Loader2Icon, LockIcon } from 'lucide-react'
import {
    loadMercadoPago,
    toCardInput,
    type CardBrickController,
    type CardFormData,
} from '../../services/payments'
import type { CardPaymentInput } from '../../services/orders'

interface CardPaymentFormProps {
    publicKey: string
    amount: number
    maxInstallments: number
    payerEmail: string
    // resolve quando o pedido terminou (aprovado ou recusado); o formulário
    // recusado é montado de novo pela página, com outra key
    onSubmit: (card: CardPaymentInput) => Promise<void>
}

// Formulário de cartão do Mercado Pago, dentro de um iframe dele: o número do
// cartão vira um token no navegador e só o token vem para a nossa API.
export default function CardPaymentForm({
    publicKey,
    amount,
    maxInstallments,
    payerEmail,
    onSubmit,
}: CardPaymentFormProps) {
    const containerId = `card-brick-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
    const [attempt, setAttempt] = useState(0)

    const submit = useEffectEvent(async (data: CardFormData) => {
        const card = toCardInput(data)
        if (!card) throw new Error('Dados do cartão incompletos')
        await onSubmit(card)
    })

    useEffect(() => {
        let cancelled = false
        let controller: CardBrickController | null = null
        loadMercadoPago()
            .then((MercadoPago) => {
                if (cancelled) return null
                const mp = new MercadoPago(publicKey, { locale: 'pt-BR' })
                return mp.bricks().create('cardPayment', containerId, {
                    initialization: { amount, payer: { email: payerEmail } },
                    customization: {
                        visual: {
                            style: { theme: 'default' },
                            // o padrão diz "crédito ou débito"; aqui é só crédito
                            texts: { formTitle: 'Cartão de crédito' },
                        },
                        paymentMethods: {
                            maxInstallments,
                            // só crédito
                            types: { excluded: ['debit_card', 'prepaid_card'] },
                        },
                    },
                    callbacks: {
                        onReady: () => {
                            if (!cancelled) setState('ready')
                        },
                        onSubmit: (data: CardFormData) => submit(data),
                        onError: (error: unknown) => {
                            console.error('Mercado Pago:', error)
                        },
                    },
                })
            })
            .then((created) => {
                if (!created) return
                if (cancelled) created.unmount()
                else controller = created
            })
            .catch(() => {
                if (!cancelled) setState('error')
            })

        return () => {
            cancelled = true
            controller?.unmount()
        }
    }, [publicKey, amount, maxInstallments, payerEmail, containerId, attempt])

    return (
        <div>
            {state === 'loading' && (
                <p className="text-app-text-light flex-center gap-2 py-6 text-sm">
                    <Loader2Icon className="size-4 animate-spin" />
                    Carregando o pagamento seguro...
                </p>
            )}
            {state === 'error' && (
                <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
                    <p>
                        Não foi possível abrir o pagamento com cartão. Confira a
                        internet ou desative o bloqueador de anúncios nesta
                        página.
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            setState('loading')
                            setAttempt((n) => n + 1)
                        }}
                        className="mt-2 font-semibold underline"
                    >
                        Tentar de novo
                    </button>
                </div>
            )}
            <div id={containerId} />
            {state === 'ready' && (
                <p className="text-app-text-light mt-2 flex items-center gap-1.5 text-xs">
                    <LockIcon className="size-3" />
                    Os dados do cartão vão direto para o Mercado Pago.
                </p>
            )}
        </div>
    )
}

import type { PaymentConfig } from '../types'
import { request } from './api'
import type { CardPaymentInput } from './orders'

// Pagamento online pelo Mercado Pago: a API diz se a loja recebe online e qual a
// chave pública; o formulário de cartão vem do MercadoPago.js, que gera o token no
// navegador (o número do cartão nunca chega à nossa API).

export const getPaymentConfig = async (
    storeId: string,
    signal?: AbortSignal
) => {
    const data = await request<{ payments: PaymentConfig }>(
        `/payments/config?storeId=${encodeURIComponent(storeId)}`,
        { signal }
    )
    return data.payments
}

const SDK_URL = 'https://sdk.mercadopago.com/js/v2'

// Só o que usamos do MercadoPago.js v2 (Card Payment Brick)
export interface CardBrickController {
    unmount: () => void
}

export interface MercadoPagoInstance {
    bricks: () => {
        create: (
            brick: 'cardPayment',
            containerId: string,
            settings: unknown
        ) => Promise<CardBrickController>
    }
}

type MercadoPagoConstructor = new (
    publicKey: string,
    options?: { locale?: string }
) => MercadoPagoInstance

declare global {
    interface Window {
        MercadoPago?: MercadoPagoConstructor
    }
}

let sdk: Promise<MercadoPagoConstructor> | null = null

// carrega o script uma vez; se falhar (sem internet, bloqueador), tenta de novo na próxima
export const loadMercadoPago = (): Promise<MercadoPagoConstructor> => {
    if (window.MercadoPago) return Promise.resolve(window.MercadoPago)
    sdk ??= new Promise<MercadoPagoConstructor>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = SDK_URL
        script.async = true
        script.onload = () => {
            if (window.MercadoPago) resolve(window.MercadoPago)
            else reject(new Error('MercadoPago.js não carregou'))
        }
        script.onerror = () => {
            script.remove()
            reject(new Error('MercadoPago.js não carregou'))
        }
        document.head.appendChild(script)
    }).catch((error: unknown) => {
        sdk = null
        throw error
    })
    return sdk
}

// O que o Card Payment Brick entrega no onSubmit (formato da API de pagamentos)
export interface CardFormData {
    token?: string
    payment_method_id?: string
    installments?: number | string
    payer?: {
        email?: string
        identification?: { type?: string; number?: string }
    }
}

export const toCardInput = (data: CardFormData): CardPaymentInput | null => {
    if (!data.token || !data.payment_method_id) return null
    const identification = data.payer?.identification
    const number = identification?.number?.replace(/\D/g, '')
    return {
        token: data.token,
        paymentMethodId: data.payment_method_id,
        installments: Number(data.installments) || 1,
        ...(data.payer?.email ? { payerEmail: data.payer.email } : {}),
        ...(identification?.type && number
            ? {
                  identificationType: identification.type.toUpperCase(),
                  identificationNumber: number,
              }
            : {}),
    }
}

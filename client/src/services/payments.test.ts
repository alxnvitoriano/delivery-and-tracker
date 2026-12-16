import { afterEach, describe, expect, it, vi } from 'vitest'
import { toCardInput } from './payments'

// o carregador guarda o script entre chamadas: cada teste usa um módulo novo
const freshLoader = async () => {
    vi.resetModules()
    return (await import('./payments')).loadMercadoPago
}

describe('toCardInput', () => {
    it('leva só o token e os dados de cobrança, nunca o número do cartão', () => {
        expect(
            toCardInput({
                token: 'abc123token',
                payment_method_id: 'master',
                installments: '1',
                payer: {
                    email: 'ana@exemplo.com',
                    identification: { type: 'cpf', number: '123.456.789-09' },
                },
            })
        ).toEqual({
            token: 'abc123token',
            paymentMethodId: 'master',
            installments: 1,
            payerEmail: 'ana@exemplo.com',
            identificationType: 'CPF',
            identificationNumber: '12345678909',
        })
    })

    it('sem documento nem e-mail, manda só o cartão', () => {
        expect(toCardInput({ token: 't', payment_method_id: 'visa' })).toEqual({
            token: 't',
            paymentMethodId: 'visa',
            installments: 1,
        })
    })

    it('sem token, não há o que cobrar', () => {
        expect(toCardInput({ payment_method_id: 'visa' })).toBeNull()
        expect(toCardInput({ token: 't' })).toBeNull()
    })
})

describe('loadMercadoPago', () => {
    afterEach(() => {
        document.head
            .querySelectorAll('script[src*="mercadopago"]')
            .forEach((script) => script.remove())
        delete window.MercadoPago
    })

    const sdkScripts = () =>
        document.head.querySelectorAll<HTMLScriptElement>(
            'script[src="https://sdk.mercadopago.com/js/v2"]'
        )

    it('carrega o script uma vez só', async () => {
        const loadMercadoPago = await freshLoader()
        const first = loadMercadoPago()
        const second = loadMercadoPago()
        expect(sdkScripts()).toHaveLength(1)

        const MercadoPago = function () {} as unknown as NonNullable<
            Window['MercadoPago']
        >
        window.MercadoPago = MercadoPago
        sdkScripts()[0].dispatchEvent(new Event('load'))
        await expect(first).resolves.toBe(MercadoPago)
        await expect(second).resolves.toBe(MercadoPago)
    })

    it('se o script falhar, tenta de novo na próxima vez', async () => {
        const loadMercadoPago = await freshLoader()
        const failed = loadMercadoPago()
        sdkScripts()[0].dispatchEvent(new Event('error'))
        await expect(failed).rejects.toThrow('não carregou')
        expect(sdkScripts()).toHaveLength(0)

        void loadMercadoPago().catch(() => {})
        expect(sdkScripts()).toHaveLength(1)
    })
})

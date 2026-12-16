import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PaymentConfig, PaymentDetails } from '../../types'
import PaymentStep from './PaymentStep'

const ENABLED: PaymentConfig = {
    enabled: true,
    publicKey: 'TEST-public-key',
    pixExpirationMinutes: 30,
    cardMaxInstallments: 1,
}

const renderStep = (
    payment: PaymentDetails,
    onlinePayments: PaymentConfig | null
) => {
    const onChange = vi.fn()
    const onContinue = vi.fn()
    render(
        <PaymentStep
            payment={payment}
            onChange={onChange}
            orderTotal={50}
            onlinePayments={onlinePayments}
            onBack={vi.fn()}
            onContinue={onContinue}
        />
    )
    return { onChange, onContinue }
}

describe('PaymentStep', () => {
    it('com o Mercado Pago ligado, oferece Pix e cartão online', () => {
        const { onChange } = renderStep(
            { method: null, changeFor: '' },
            ENABLED
        )
        fireEvent.click(screen.getByRole('radio', { name: /^Pix/ }))
        expect(onChange).toHaveBeenCalledWith({ method: 'PIX', changeFor: '' })
        expect(
            screen.getByRole('radio', { name: /Cartão de crédito online/ })
        ).toBeTruthy()
        expect(screen.getAllByRole('radio')).toHaveLength(4)
    })

    it('Pix escolhido: explica o QR Code e o prazo', () => {
        const { onContinue } = renderStep(
            { method: 'PIX', changeFor: '' },
            ENABLED
        )
        expect(screen.getByText(/O Pix vale por 30/)).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: /Revisar pedido/ }))
        expect(onContinue).toHaveBeenCalled()
    })

    it('sem o Mercado Pago, só os pagamentos na entrega', () => {
        renderStep(
            { method: null, changeFor: '' },
            { ...ENABLED, enabled: false, publicKey: null }
        )
        expect(screen.getAllByRole('radio')).toHaveLength(2)
        expect(screen.getAllByText('Indisponível')).toHaveLength(2)
    })

    it('online escolhido, mas o Mercado Pago saiu do ar: não avança', () => {
        const { onContinue } = renderStep(
            { method: 'CARD_ONLINE', changeFor: '' },
            null
        )
        fireEvent.click(screen.getByRole('button', { name: /Revisar pedido/ }))
        expect(onContinue).not.toHaveBeenCalled()
        expect(
            screen.getByText('Pagamento online indisponível agora')
        ).toBeTruthy()
    })
})

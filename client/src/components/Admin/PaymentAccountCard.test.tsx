import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PaymentAccount } from '../../types'
import { ApiError } from '../../services/api'
import {
    disconnectPaymentAccount,
    getPaymentAccount,
    startPaymentAccount,
} from '../../services/stores'
import PaymentAccountCard from './PaymentAccountCard'

// "Receber online": a loja conecta a conta dela do Mercado Pago.

vi.mock('../../services/stores', () => ({
    getPaymentAccount: vi.fn(),
    startPaymentAccount: vi.fn(),
    disconnectPaymentAccount: vi.fn(),
}))

const NONE: PaymentAccount = {
    available: true,
    status: null,
    accountNumber: null,
    connectedAt: null,
}
const CONNECTED: PaymentAccount = {
    available: true,
    status: 'CONNECTED',
    accountNumber: '241983636',
    connectedAt: '2026-12-12T12:00:00.000Z',
}

const renderCard = (account: PaymentAccount) => {
    vi.mocked(getPaymentAccount).mockResolvedValue(account)
    const goTo = vi.fn()
    const view = render(
        <PaymentAccountCard
            storeId="s1"
            goTo={goTo}
        />
    )
    return { goTo, ...view }
}

const button = (name: string) => screen.findByRole('button', { name })

describe('conta do Mercado Pago da loja', () => {
    beforeEach(() => {
        vi.stubGlobal(
            'confirm',
            vi.fn(() => true)
        )
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.resetAllMocks()
    })

    it('sem conta: explica e leva para o Mercado Pago', async () => {
        vi.mocked(startPaymentAccount).mockResolvedValue('https://mp.test/auth')
        const { goTo } = renderCard(NONE)

        fireEvent.click(await button('Conectar Mercado Pago'))
        await waitFor(() =>
            expect(goTo).toHaveBeenCalledWith('https://mp.test/auth')
        )
        expect(startPaymentAccount).toHaveBeenCalledWith('s1')
        expect(
            screen.getByText(/só a taxa de serviço de R\$ 0,99/i)
        ).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Desconectar' })).toBeNull()
    })

    it('se não der para começar, avisa e deixa tentar de novo', async () => {
        vi.mocked(startPaymentAccount).mockRejectedValue(
            new ApiError(503, 'PAYMENT_UNAVAILABLE', 'Fora do ar.')
        )
        const { goTo } = renderCard(NONE)
        const connect = (await button(
            'Conectar Mercado Pago'
        )) as HTMLButtonElement
        fireEvent.click(connect)
        await waitFor(() => expect(connect.disabled).toBe(false))
        expect(goTo).not.toHaveBeenCalled()
    })

    it('conectada: mostra o número da conta e desconecta só com confirmação', async () => {
        vi.mocked(disconnectPaymentAccount).mockResolvedValue(NONE)
        renderCard(CONNECTED)
        expect(await screen.findByText(/nº 241983636/)).toBeTruthy()

        vi.mocked(window.confirm).mockReturnValueOnce(false)
        fireEvent.click(await button('Desconectar'))
        expect(disconnectPaymentAccount).not.toHaveBeenCalled()

        fireEvent.click(await button('Desconectar'))
        expect(await button('Conectar Mercado Pago')).toBeTruthy()
        expect(disconnectPaymentAccount).toHaveBeenCalledWith('s1')
    })

    it('autorização perdida: avisa e pede para conectar de novo', async () => {
        renderCard({ ...CONNECTED, status: 'RECONNECT' })
        expect(await button('Conectar de novo')).toBeTruthy()
        expect(screen.getByRole('alert').textContent).toMatch(
            /nova autorização da conta nº 241983636/
        )
    })

    it('some enquanto a plataforma não liga o pagamento online', async () => {
        const { container } = renderCard({ ...NONE, available: false })
        await waitFor(() => expect(container.textContent).toBe(''))
    })

    it('erro ao carregar: tenta de novo', async () => {
        renderCard(NONE)
        await button('Conectar Mercado Pago')
        vi.mocked(getPaymentAccount).mockRejectedValueOnce(
            new ApiError(500, 'INTERNAL', 'Erro interno.')
        )
        render(<PaymentAccountCard storeId="s2" />)
        fireEvent.click(await button('Tentar de novo'))
        await waitFor(() =>
            expect(
                screen.getAllByRole('button', { name: 'Conectar Mercado Pago' })
            ).toHaveLength(2)
        )
    })
})

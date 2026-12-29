import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../services/api'
import { finishPaymentAccount } from '../../services/stores'
import ConnectMercadoPago from './ConnectMercadoPago'

// Volta do Mercado Pago depois de a loja autorizar (ou não) a conta dela.

vi.mock('../../services/stores', () => ({ finishPaymentAccount: vi.fn() }))

vi.mock('../../context/useAuth', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../context/useAuth')>()),
    useAuth: () => ({ user: { role: 'LOJISTA' } }),
}))

const renderAt = (search: string) =>
    render(
        <StrictMode>
            <MemoryRouter initialEntries={[`/conectar-mercado-pago${search}`]}>
                <Routes>
                    <Route
                        path="/conectar-mercado-pago"
                        element={<ConnectMercadoPago />}
                    />
                    <Route
                        path="/painel/store"
                        element={<p>Minha loja</p>}
                    />
                </Routes>
            </MemoryRouter>
        </StrictMode>
    )

describe('volta do Mercado Pago', () => {
    beforeEach(() => {
        vi.mocked(finishPaymentAccount).mockReset()
    })

    it('autorizado: manda o código uma vez só e volta para a loja', async () => {
        vi.mocked(finishPaymentAccount).mockResolvedValue({
            storeId: 's1',
            account: {
                available: true,
                status: 'CONNECTED',
                accountNumber: '1',
                connectedAt: '',
            },
        })
        renderAt('?code=TG-1&state=abc.def')
        expect(await screen.findByText('Minha loja')).toBeTruthy()
        expect(vi.mocked(finishPaymentAccount).mock.calls).toEqual([
            [{ code: 'TG-1', state: 'abc.def' }],
        ])
    })

    it('recusado no Mercado Pago: explica, sem chamar a API', () => {
        renderAt('?error=access_denied&state=abc.def')
        expect(screen.getByRole('alert').textContent).toMatch(/Nada mudou/)
        expect(finishPaymentAccount).not.toHaveBeenCalled()
        expect(
            screen
                .getByRole('link', { name: 'Voltar para Minha loja' })
                .getAttribute('href')
        ).toBe('/painel/store')
    })

    it('a API recusou: mostra o motivo', async () => {
        vi.mocked(finishPaymentAccount).mockRejectedValue(
            new ApiError(400, 'INVALID_OPERATION', 'O link venceu.')
        )
        renderAt('?code=TG-1&state=abc.def')
        expect(await screen.findByText('O link venceu.')).toBeTruthy()
    })
})

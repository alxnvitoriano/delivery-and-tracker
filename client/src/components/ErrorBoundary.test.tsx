import { fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from './ErrorBoundary'

const Broken = (): never => {
    throw new Error('arquivo da página não existe mais')
}

describe('ErrorBoundary', () => {
    // o React repete o erro no console
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    it('mostra um aviso no lugar da tela branca, e some ao ir para outra página', () => {
        render(
            <MemoryRouter initialEntries={['/']}>
                <Link to="/quebrada">Abrir</Link>
                <Link to="/">Voltar</Link>
                <ErrorBoundary>
                    <Routes>
                        <Route
                            path="/"
                            element={<p>Início</p>}
                        />
                        <Route
                            path="/quebrada"
                            element={<Broken />}
                        />
                    </Routes>
                </ErrorBoundary>
            </MemoryRouter>
        )
        fireEvent.click(screen.getByText('Abrir'))
        expect(screen.getByRole('alert').textContent).toContain(
            'Não foi possível abrir esta página'
        )
        expect(
            screen.getByRole('button', { name: 'Tentar de novo' })
        ).toBeTruthy()

        fireEvent.click(screen.getByText('Voltar'))
        expect(screen.queryByRole('alert')).toBeNull()
        expect(screen.getByText('Início')).toBeTruthy()
    })
})

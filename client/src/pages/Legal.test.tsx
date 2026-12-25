import { fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PrivacyPage, TermsPage } from './Legal'

// Termos e privacidade (pages/Legal.tsx). No Chrome novo, window.scrollTo devolve
// uma Promise; se ela sai do efeito, o React a chama como limpeza ao trocar de
// página e a tela fica em branco.

describe('páginas legais', () => {
    beforeEach(() => {
        vi.stubGlobal(
            'scrollTo',
            vi.fn(() => Promise.resolve())
        )
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it.each([
        ['/termos', 'Termos de Uso'],
        ['/privacidade', 'Política de Privacidade'],
    ])('%s abre no topo e deixa ir para outra página', (path, title) => {
        render(
            <MemoryRouter initialEntries={[path]}>
                <Link to="/lojas">Lojas</Link>
                <Routes>
                    <Route
                        path="/termos"
                        element={<TermsPage />}
                    />
                    <Route
                        path="/privacidade"
                        element={<PrivacyPage />}
                    />
                    <Route
                        path="/lojas"
                        element={<p>Lista de lojas</p>}
                    />
                </Routes>
            </MemoryRouter>
        )
        expect(
            screen.getByRole('heading', { level: 1, name: title })
        ).toBeTruthy()
        expect(window.scrollTo).toHaveBeenCalledWith(0, 0)

        fireEvent.click(screen.getByRole('link', { name: 'Lojas' }))
        expect(screen.getByText('Lista de lojas')).toBeTruthy()
    })
})

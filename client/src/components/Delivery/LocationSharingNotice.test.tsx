import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { SharingStatus } from '../../hooks/useLocationSharing'
import LocationSharingNotice from './LocationSharingNotice'

describe('LocationSharingNotice', () => {
    it('não aparece com o envio desligado', () => {
        const { container } = render(
            <LocationSharingNotice sharing={{ status: 'off', sentAt: null }} />
        )
        expect(container.innerHTML).toBe('')
    })

    it.each<[Exclude<SharingStatus, 'off'>, string]>([
        ['locating', 'Ativando sua localização...'],
        ['sharing', 'O cliente está vendo você no mapa'],
        ['failed', 'Não foi possível enviar sua localização'],
        ['unavailable', 'Sem sinal de GPS'],
        ['denied', 'Localização bloqueada'],
        ['unsupported', 'Este navegador não informa a localização'],
    ])('estado %s: "%s"', (status, title) => {
        render(<LocationSharingNotice sharing={{ status, sentAt: null }} />)
        expect(screen.getByRole('status').textContent).toContain(title)
        expect(screen.getByRole('status').textContent).not.toContain(
            'Último envio'
        )
    })

    it('mostra a hora do último envio aceito', () => {
        render(
            <LocationSharingNotice
                sharing={{ status: 'sharing', sentAt: new Date() }}
            />
        )
        expect(screen.getByRole('status').textContent).toMatch(
            /Último envio às \d{2}:\d{2}:\d{2}\.$/
        )
    })
})

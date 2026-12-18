import { useState } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GeoPoint } from '../../types'
import { getStoreLocation, lookupCep, searchPlaces } from '../../services/geo'
import { EMPTY_LOCATION, type LocationDraft } from '../../utils/address'
import LocationFields from './LocationFields'

// o GPS do navegador precisa existir antes do módulo ler GEOLOCATION_SUPPORTED
const gps = vi.hoisted(() => {
    const getCurrentPosition = vi.fn()
    Object.defineProperty(globalThis.navigator, 'geolocation', {
        value: { getCurrentPosition },
        configurable: true,
    })
    return { getCurrentPosition }
})

vi.mock('../../services/geo', () => ({
    getStoreLocation: vi.fn(),
    lookupCep: vi.fn(),
    searchPlaces: vi.fn(),
}))

// o Leaflet não desenha no jsdom: o mapa falso mostra onde está o alfinete
vi.mock('../Map/PinMap', () => ({
    default: ({ value }: { value: GeoPoint | null }) => (
        <p data-testid="pin">
            {value ? `${value.lat},${value.lng}` : 'sem alfinete'}
        </p>
    ),
}))

function Harness() {
    const [draft, setDraft] = useState<LocationDraft>(EMPTY_LOCATION)
    return (
        <LocationFields
            value={draft}
            onChange={(changes) =>
                setDraft((prev) => ({ ...prev, ...changes }))
            }
            errors={{}}
        />
    )
}

const field = (label: string) =>
    screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement

const position = (accuracy: number, lat = -18.0801, lng = -39.5602) => ({
    coords: { latitude: lat, longitude: lng, accuracy },
})

beforeEach(() => {
    vi.mocked(getStoreLocation).mockReset().mockResolvedValue({
        address: 'Avenida Central, 536, Centro',
        city: 'Mucuri',
        state: 'BA',
        zip: '45930000',
        lat: -18.0865,
        lng: -39.5513,
    })
    vi.mocked(lookupCep).mockReset()
    vi.mocked(searchPlaces).mockReset()
    gps.getCurrentPosition.mockReset()
})

describe('LocationFields', () => {
    it('CEP de cidade única preenche cidade e estado e pede a rua', async () => {
        vi.mocked(lookupCep).mockResolvedValue({
            zip: '45930000',
            street: '',
            district: '',
            city: 'Mucuri',
            state: 'BA',
        })
        render(<Harness />)

        fireEvent.change(screen.getByLabelText('CEP'), {
            target: { value: '45930000' },
        })

        expect(
            await screen.findByText('CEP único de Mucuri: busque a rua abaixo.')
        ).toBeTruthy()
        expect(lookupCep).toHaveBeenCalledWith('45930000')
        expect(field('CEP').value).toBe('45930-000')
        expect(field('Cidade').value).toBe('Mucuri')
        expect(field('Estado').value).toBe('BA')
    })

    it('a rua escolhida na busca preenche o bairro e põe o alfinete nela', async () => {
        vi.mocked(searchPlaces).mockResolvedValue([
            {
                label: 'Rua Severino Vieira, Centro, Mucuri - BA',
                street: 'Rua Severino Vieira',
                number: '',
                district: 'Centro',
                city: 'Mucuri',
                state: 'BA',
                zip: '45938000',
                lat: -18.0801,
                lng: -39.5602,
            },
        ])
        render(<Harness />)

        fireEvent.change(screen.getByRole('combobox', { name: 'Rua' }), {
            target: { value: 'Rua Severino' },
        })
        const option = await screen.findByRole('option', {
            name: 'Rua Severino Vieira, Centro, Mucuri - BA',
        })
        expect(searchPlaces).toHaveBeenCalledWith(
            'Rua Severino',
            expect.any(AbortSignal)
        )
        fireEvent.click(option)

        expect(screen.getByTestId('pin').textContent).toBe('-18.0801,-39.5602')
        expect(field('Rua').value).toBe('Rua Severino Vieira')
        expect(field('Bairro').value).toBe('Centro')
        expect(field('Cidade').value).toBe('Mucuri')
        expect(field('Estado').value).toBe('BA')
        expect(field('CEP').value).toBe('45938-000')
        expect(
            screen.getByText(/O alfinete está na rua\. Arraste/)
        ).toBeTruthy()
        expect(screen.queryByRole('listbox')).toBeNull()
    })

    it('recusa a localização imprecisa do computador (ex.: Porto Seguro no lugar de Mucuri)', async () => {
        gps.getCurrentPosition.mockImplementation((resolve) =>
            resolve(position(18_000, -16.4497, -39.0647))
        )
        render(<Harness />)

        fireEvent.click(
            screen.getByRole('button', { name: 'Estou aqui agora' })
        )

        expect((await screen.findByRole('alert')).textContent).toMatch(
            /erro de até 18\.000 m/
        )
        expect(screen.getByTestId('pin').textContent).toBe('sem alfinete')
    })

    it('GPS preciso põe o alfinete na posição', async () => {
        gps.getCurrentPosition.mockImplementation((resolve) =>
            resolve(position(12))
        )
        render(<Harness />)

        fireEvent.click(
            screen.getByRole('button', { name: 'Estou aqui agora' })
        )

        await waitFor(() =>
            expect(screen.getByTestId('pin').textContent).toBe(
                '-18.0801,-39.5602'
            )
        )
        expect(screen.queryByRole('alert')).toBeNull()
    })
})

import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Address } from '../../types'
import AddressStep from './AddressStep'

const casa = {
    id: 'casa',
    label: 'Casa',
    address: 'Rua das Flores, 120, Centro',
    city: 'Mucuri',
    state: 'BA',
    zip: '45930000',
    isDefault: false,
    lat: -18.0864,
    lng: -39.5512,
} as Address
const longe = {
    ...casa,
    id: 'longe',
    label: 'Sítio',
    city: 'Nova Viçosa',
    isDefault: true,
}

describe('AddressStep', () => {
    it('endereço fora da área aparece com o motivo e não pode ser escolhido', () => {
        render(
            <AddressStep
                addresses={[longe, casa]}
                error={null}
                onRetry={vi.fn()}
                selectedAddressId="casa"
                onSelect={vi.fn()}
                onSaved={vi.fn()}
                onContinue={vi.fn()}
            />
        )
        const [sitio, mucuri] = screen.getAllByRole<HTMLInputElement>('radio')
        expect(sitio!.disabled).toBe(true)
        expect(mucuri!.disabled).toBe(false)
        expect(mucuri!.checked).toBe(true)
        expect(screen.getAllByText(/Fora da área de entrega/)).toHaveLength(1)
    })
})

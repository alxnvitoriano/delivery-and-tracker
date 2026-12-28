import type { VehicleType } from '../../types'

export type { VehicleType }

export const VEHICLE_OPTIONS: { value: VehicleType; label: string }[] = [
    { value: 'bike', label: 'Moto' },
    { value: 'scooter', label: 'Scooter' },
    { value: 'car', label: 'Carro' },
    { value: 'bicycle', label: 'Bicicleta' },
]

export const getVehicleLabel = (vehicle: string) =>
    VEHICLE_OPTIONS.find((option) => option.value === vehicle)?.label ?? vehicle

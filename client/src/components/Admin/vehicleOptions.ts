import type { DeliveryPartner } from '../../types'

export type VehicleType = DeliveryPartner['vehicleType']

export const VEHICLE_OPTIONS: { value: VehicleType; label: string }[] = [
    { value: 'bike', label: 'Moto' },
    { value: 'scooter', label: 'Scooter' },
    { value: 'car', label: 'Carro' },
]

export const getVehicleLabel = (vehicle: string) =>
    VEHICLE_OPTIONS.find((option) => option.value === vehicle)?.label ?? vehicle

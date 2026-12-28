// Mesmos valores usados pelo front (client/src/components/Admin/vehicleOptions.ts).
// "bike" é a moto (nome que já estava no banco); "bicycle", a bicicleta.
export const VEHICLE_TYPES = ['bicycle', 'bike', 'scooter', 'car'] as const

export type VehicleType = (typeof VEHICLE_TYPES)[number]

const VEHICLE_LABELS: Record<VehicleType, string> = {
    bicycle: 'Bicicleta',
    bike: 'Moto',
    scooter: 'Scooter',
    car: 'Carro',
}

export const vehicleLabel = (vehicle: string): string =>
    (VEHICLE_LABELS as Record<string, string | undefined>)[vehicle] ?? vehicle

// veículo com motor pede habilitação e placa
export const needsLicense = (vehicle: VehicleType): boolean => vehicle !== 'bicycle'

// Mesmos valores usados pelo front (client/src/components/Admin/vehicleOptions.ts).
export const VEHICLE_TYPES = ['bike', 'scooter', 'car'] as const

export type VehicleType = (typeof VEHICLE_TYPES)[number]

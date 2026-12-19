import type { StoreStatus } from '../types'

// situação da loja na vitrine, como a plataforma decide
export const STORE_STATUS_LABELS: Record<StoreStatus, string> = {
    PENDING: 'Aguardando aprovação',
    ACTIVE: 'Na vitrine',
    SUSPENDED: 'Suspensa',
    REJECTED: 'Recusada',
}

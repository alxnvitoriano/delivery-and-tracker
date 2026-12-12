import { useEffect, useState } from 'react'
import {
    dummyAdminDashboardData,
    dummyDashboardOrdersData,
    dummyDeliveryPartnerData,
    dummyProducts,
} from '../../assets/assets'
import type { AdminStats, DeliveryPartner, Order, Product } from '../../types'

/*
 * Fonte de dados do painel admin enquanto não há API: troque estas funções
 * pelas chamadas ao backend. Os pedidos de exemplo trazem só parte dos dados
 * do entregador (sem veículo, avatar...), por isso a conversão explícita.
 */
export const getAdminStats = (): AdminStats =>
    dummyAdminDashboardData as unknown as AdminStats

export const getOrders = (): Order[] =>
    dummyDashboardOrdersData as unknown as Order[]

export const getDeliveryPartners = (): DeliveryPartner[] =>
    dummyDeliveryPartnerData as DeliveryPartner[]

export const getProducts = (): Product[] => dummyProducts

// simula o tempo de resposta da API
export const useSimulatedLoading = (enabled = true, ms = 1000) => {
    const [loading, setLoading] = useState(enabled)

    useEffect(() => {
        if (!enabled) return
        const timer = setTimeout(() => setLoading(false), ms)
        return () => clearTimeout(timer)
    }, [enabled, ms])

    return loading
}

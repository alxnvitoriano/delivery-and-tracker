import { useMemo, useState, type ReactNode } from 'react'
import Loading from '../components/Loading'
import { useRemoteData } from '../hooks/useRemoteData'
import { errorMessage } from '../services/api'
import { getStore, listStores } from '../services/stores'
import type { AdminStore } from '../types'
import { useAuth } from './useAuth'
import { PanelStoreContext, type PanelStoreContextType } from './usePanelStore'

// a loja que o ADMIN deixou aberta da última vez
const SELECTED_STORE_KEY = 'mucurifood:panel-store'

const readSelected = () => {
    try {
        return localStorage.getItem(SELECTED_STORE_KEY)
    } catch {
        return null
    }
}

const NO_STORES: AdminStore[] = []

// Decide a loja do painel: a do lojista, ou a escolhida pelo ADMIN (sem
// escolha, a primeira: a loja principal). Até saber qual é, mostra o carregando.
export function PanelStoreProvider({ children }: { children: ReactNode }) {
    const { user } = useAuth()
    const isPlatformAdmin = user?.role === 'ADMIN'
    const [selected, setSelected] = useState(readSelected)

    const storeList = useRemoteData(isPlatformAdmin ? 'panel-stores' : null, listStores)
    const stores = storeList.data ?? storeList.lastData ?? NO_STORES

    const storeId = isPlatformAdmin
        ? (stores.find((store) => store.id === selected) ?? stores[0])?.id
        : user?.storeManager?.storeId

    const current = useRemoteData(storeId ? `panel-store:${storeId}` : null, (signal) =>
        getStore(storeId!, signal)
    )

    const value = useMemo<PanelStoreContextType | null>(() => {
        if (!storeId) return null
        return {
            base: isPlatformAdmin ? '/admin' : '/painel',
            isPlatformAdmin,
            storeId,
            store: current.data ?? (current.lastData?.id === storeId ? current.lastData : undefined),
            storeError: current.error,
            reloadStore: current.reload,
            stores,
            selectStore: (id) => {
                setSelected(id)
                try {
                    localStorage.setItem(SELECTED_STORE_KEY, id)
                } catch {
                    // navegador sem armazenamento: a escolha vale só nesta aba
                }
            },
            storeSaved: (store) => {
                current.mutate(() => store)
                if (isPlatformAdmin) storeList.mutate((list) => list.map((item) => (item.id === store.id ? { ...item, ...store } : item)))
            },
            reloadStores: storeList.reload,
        }
    }, [storeId, isPlatformAdmin, current, stores, storeList])

    if (!value) {
        if (isPlatformAdmin && storeList.error)
            return <PanelMessage>{errorMessage(storeList.error, 'Não foi possível carregar as lojas.')}</PanelMessage>
        if (isPlatformAdmin && storeList.loading) return <Loading />
        return (
            <PanelMessage>
                {isPlatformAdmin
                    ? 'Nenhuma loja cadastrada ainda.'
                    : 'Sua conta não está ligada a nenhuma loja. Fale com a plataforma.'}
            </PanelMessage>
        )
    }

    return <PanelStoreContext.Provider value={value}>{children}</PanelStoreContext.Provider>
}

function PanelMessage({ children }: { children: ReactNode }) {
    return (
        <div className="bg-app-cream flex min-h-screen items-center justify-center p-6">
            <p className="border-app-border text-app-text-light rounded-2xl border bg-white p-6 text-center text-sm">
                {children}
            </p>
        </div>
    )
}

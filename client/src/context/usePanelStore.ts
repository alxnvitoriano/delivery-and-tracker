import { createContext, useContext } from 'react'
import type { AdminStore, PanelStore } from '../types'

// A loja aberta no painel. O LOJISTA sempre vê a dele; o ADMIN da plataforma
// escolhe qual loja cuidar (a escolha fica salva neste navegador).
export interface PanelStoreContextType {
    // começo dos links do painel: '/admin' (plataforma) ou '/painel' (lojista)
    base: string
    isPlatformAdmin: boolean
    storeId: string
    // a loja aberta; undefined enquanto carrega ou se falhou
    store: PanelStore | undefined
    // por que a loja não carregou
    storeError: unknown
    reloadStore: () => void
    // ADMIN: todas as lojas, para escolher; LOJISTA: vazio
    stores: AdminStore[]
    selectStore: (id: string) => void
    // depois de salvar a loja: atualiza o nome, o seletor e o resto do painel
    storeSaved: (store: PanelStore) => void
    // depois de criar uma loja (ADMIN)
    reloadStores: () => void
}

// Fica fora do PanelStoreContext.tsx para o Fast Refresh do Vite, que só
// recarrega sem perder estado arquivos .tsx que exportam apenas componentes.
export const PanelStoreContext = createContext<PanelStoreContextType | undefined>(undefined)

export function usePanelStore() {
    const context = useContext(PanelStoreContext)
    if (!context) throw new Error('usePanelStore must be used within PanelStoreProvider')
    return context
}

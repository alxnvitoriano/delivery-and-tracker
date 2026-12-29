import { lazy, type ComponentType } from 'react'

// Cada versão publicada troca o nome dos arquivos das páginas. Quem está com o
// site aberto ainda pede os da versão anterior, que não existem mais. Nesse caso
// a página é recarregada, uma vez, para pegar a versão nova: a troca de página já
// mudou a URL, então a pessoa cai onde queria ir.

const RELOAD_KEY = 'mucurifood:page-reload'
// falhou de novo logo depois de recarregar: o problema é outro, e recarregar
// sem parar só pioraria
const RELOAD_INTERVAL_MS = 30_000

const reloadPage = () => window.location.reload()

// true quando a página está sendo recarregada
export const reloadForNewVersion = (
    now = Date.now(),
    reload = reloadPage
): boolean => {
    // sem internet, recarregar trocaria o site pela página de erro do navegador
    if (!navigator.onLine) return false
    try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
        if (now - last < RELOAD_INTERVAL_MS) return false
        sessionStorage.setItem(RELOAD_KEY, String(now))
    } catch {
        // sem sessionStorage não há como saber se já recarregou
        return false
    }
    reload()
    return true
}

// Baixa a página; se não der, recarrega o site ou deixa o erro para o ErrorBoundary
export const loadPage = async <T>(
    load: () => Promise<T>,
    reload = reloadForNewVersion
): Promise<T> => {
    try {
        return await load()
    } catch (error) {
        // enquanto o site recarrega, fica o "carregando" em vez do aviso de erro
        if (reload()) return new Promise<T>(() => {})
        throw error
    }
}

// lazy() para as páginas do App
export const lazyPage = (load: () => Promise<{ default: ComponentType }>) =>
    lazy(() => loadPage(load))

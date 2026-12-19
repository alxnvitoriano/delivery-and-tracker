import { useCart } from '../context/useCart'
import { getShowcaseStore } from '../services/stores'
import { useRemoteData } from './useRemoteData'

// A loja do carrinho como está agora na vitrine: taxa, entrega grátis, pedido
// mínimo e se está aberta. enabled false não carrega (carrinho fechado).
// Erro 404: a loja saiu da vitrine depois que os itens entraram no carrinho.
export function useCartStore(enabled = true) {
    const { cartStore } = useCart()
    const slug = enabled ? (cartStore?.slug ?? null) : null
    const request = useRemoteData(
        slug === null ? null : `showcase-store|${slug}`,
        (signal) => getShowcaseStore(slug ?? '', signal)
    )
    return {
        store: request.data,
        loading: request.loading,
        error: request.error,
        reload: request.reload,
    }
}

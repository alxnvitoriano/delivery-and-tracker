import { AlertTriangleIcon, Loader2Icon } from 'lucide-react'
import { useCart } from '../../context/useCart'
import { errorMessage } from '../../services/api'
import type { QuoteState } from './quote'

// Situação da cotação: conferindo, itens que mudaram ou erro ao conferir
const QuoteAlert = ({ quoteState }: { quoteState: QuoteState }) => {
    const { setIsCartOpen } = useCart()
    const { loading, problems, error, retry } = quoteState

    if (loading) {
        return (
            <p className="text-app-text-light flex items-center gap-2 text-xs">
                <Loader2Icon className="size-3 animate-spin" />
                Conferindo preços e disponibilidade...
            </p>
        )
    }

    if (problems) {
        return (
            <div
                role="alert"
                className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
                <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangleIcon className="size-4" />
                    Alguns itens mudaram
                </p>
                <p className="mt-1 text-xs">
                    Veja o aviso em cada item e ajuste o carrinho para
                    continuar.
                </p>
                <button
                    type="button"
                    onClick={() => setIsCartOpen(true)}
                    className="mt-2 text-xs font-semibold underline"
                >
                    Editar carrinho
                </button>
            </div>
        )
    }

    if (error) {
        return (
            <div
                role="alert"
                className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
            >
                <p>
                    {errorMessage(
                        error,
                        'Não foi possível conferir os preços.'
                    )}
                </p>
                <button
                    type="button"
                    onClick={retry}
                    className="mt-2 text-xs font-semibold underline"
                >
                    Tentar de novo
                </button>
            </div>
        )
    }

    return null
}

export default QuoteAlert

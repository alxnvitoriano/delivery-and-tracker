import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { RefreshCwIcon } from 'lucide-react'

interface BoundaryProps {
    // a página atual: ao mudar, o aviso some e a página nova é tentada
    page: string
    children: ReactNode
}

interface BoundaryState {
    failed: boolean
}

// Sem isto, um erro em qualquer componente apaga o site inteiro (tela branca).
// O React só aceita um limite de erro em forma de classe.
class Boundary extends Component<BoundaryProps, BoundaryState> {
    state: BoundaryState = { failed: false }

    static getDerivedStateFromError(): BoundaryState {
        return { failed: true }
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error('Erro na página:', error, info.componentStack)
    }

    componentDidUpdate(previous: BoundaryProps) {
        if (this.state.failed && previous.page !== this.props.page) {
            this.setState({ failed: false })
        }
    }

    render() {
        return this.state.failed ? <PageError /> : this.props.children
    }
}

function PageError() {
    return (
        <main
            role="alert"
            className="bg-app-cream flex min-h-screen flex-col items-center justify-center px-4 text-center"
        >
            <h1 className="text-app-green text-2xl font-semibold">
                Não foi possível abrir esta página
            </h1>
            <p className="text-app-text-light mt-2 max-w-sm text-sm">
                Confira a sua internet e tente de novo. O seu carrinho continua
                guardado.
            </p>
            <button
                type="button"
                onClick={() => window.location.reload()}
                className="bg-app-green mt-6 flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-medium text-white"
            >
                <RefreshCwIcon className="size-4" /> Tentar de novo
            </button>
            {/* link comum, e não do React Router: abre o site do zero */}
            <a
                href="/"
                className="text-app-green mt-4 text-sm underline"
            >
                Voltar ao início
            </a>
        </main>
    )
}

const ErrorBoundary = ({ children }: { children: ReactNode }) => {
    const { pathname } = useLocation()
    return <Boundary page={pathname}>{children}</Boundary>
}

export default ErrorBoundary

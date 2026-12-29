import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import Loading from '../../components/Loading'
import { homePathFor, useAuth } from '../../context/useAuth'
import { errorMessage } from '../../services/api'
import { finishPaymentAccount } from '../../services/stores'

// Volta do Mercado Pago (/conectar-mercado-pago): ele manda o código da
// autorização, que a API troca pelo acesso à conta da loja. Recusado, não vem código.
export default function ConnectMercadoPago() {
    const [params] = useSearchParams()
    const navigate = useNavigate()
    const { user } = useAuth()
    const storePage = `${user ? homePathFor(user.role) : ''}/store`

    const code = params.get('code')
    const state = params.get('state')
    const [failure, setFailure] = useState<string | null>(
        code && state
            ? null
            : 'A autorização não foi concluída no Mercado Pago. Nada mudou na loja.'
    )

    // o código vale uma vez só, e o StrictMode roda o efeito duas vezes
    const sent = useRef(false)
    useEffect(() => {
        if (!code || !state || sent.current) return
        sent.current = true
        finishPaymentAccount({ code, state }).then(
            () => {
                toast.success('Mercado Pago conectado!')
                // sem o código no histórico
                navigate(storePage, { replace: true })
            },
            (error: unknown) => setFailure(errorMessage(error))
        )
    }, [code, state, navigate, storePage])

    if (failure === null) return <Loading />

    return (
        <main className="bg-app-cream flex-center min-h-screen px-4">
            <div
                role="alert"
                className="max-w-md rounded-2xl bg-white p-8 text-center"
            >
                <h1 className="text-app-green mb-2 text-lg font-semibold">
                    A conta não foi conectada
                </h1>
                <p className="text-app-text-light mb-5 text-sm">{failure}</p>
                <Link
                    to={storePage}
                    replace
                    className="bg-app-green hover:bg-app-green-light inline-flex rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors"
                >
                    Voltar para Minha loja
                </Link>
            </div>
        </main>
    )
}

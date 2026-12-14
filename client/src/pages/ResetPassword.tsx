import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Loader2Icon, LockIcon } from 'lucide-react'
import AuthCard from '../components/AuthCard'
import { useAuth } from '../context/useAuth'
import { errorMessage } from '../services/api'
import { resetPassword } from '../services/auth'

const inputClass =
    'not-focus:border-app-border w-full rounded-xl border bg-white py-3 pr-4 pl-11 text-sm transition-colors'

// Aberta pelo link do e-mail: /reset-password?token=...
export default function ResetPassword() {
    const navigate = useNavigate()
    const { user, logout } = useAuth()
    const [searchParams] = useSearchParams()
    const token = searchParams.get('token') ?? ''
    const [password, setPassword] = useState('')
    const [confirmation, setConfirmation] = useState('')
    const [loading, setLoading] = useState(false)

    if (!token) {
        return (
            <AuthCard
                title="Link incompleto"
                subtitle="Abra o link exatamente como chegou no e-mail ou peça outro."
            >
                <Link
                    to="/forgot-password"
                    className="flex-center w-full rounded-xl bg-green-950 py-3 font-semibold text-white transition-colors hover:bg-green-900"
                >
                    Pedir um novo link
                </Link>
            </AuthCard>
        )
    }

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        if (password !== confirmation) {
            toast.error('As senhas não conferem.')
            return
        }
        setLoading(true)
        try {
            const message = await resetPassword(token, password)
            // o server encerrou todas as sessões; a deste navegador também sai da tela
            if (user) await logout()
            toast.success(message)
            navigate('/login', { replace: true })
        } catch (error) {
            toast.error(errorMessage(error))
            setLoading(false)
        }
    }

    return (
        <AuthCard
            title="Crie uma senha nova"
            subtitle="Depois de salvar, entre com a senha nova."
        >
            <form
                onSubmit={handleSubmit}
                className="space-y-5"
            >
                <label className="flex flex-col gap-1 text-sm">
                    Nova senha
                    <div className="relative">
                        <LockIcon className="text-app-text-light absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                        <input
                            type="password"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="********"
                            className={inputClass}
                        />
                    </div>
                    <span className="text-app-text-light text-xs">
                        Mínimo de 8 caracteres, com letras e números
                    </span>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                    Confirme a nova senha
                    <div className="relative">
                        <LockIcon className="text-app-text-light absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                        <input
                            type="password"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={confirmation}
                            onChange={(e) => setConfirmation(e.target.value)}
                            placeholder="********"
                            className={inputClass}
                        />
                    </div>
                </label>
                <button
                    type="submit"
                    disabled={loading}
                    className="flex-center w-full rounded-xl bg-green-950 py-3 font-semibold text-white transition-colors hover:bg-green-900 disabled:opacity-50"
                >
                    {loading ? (
                        <Loader2Icon className="animate-spin" />
                    ) : (
                        'Salvar senha nova'
                    )}
                </button>
            </form>
        </AuthCard>
    )
}

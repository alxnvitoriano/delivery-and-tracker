import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Loader2Icon, MailCheckIcon, MailIcon } from 'lucide-react'
import AuthCard from '../components/AuthCard'
import { errorMessage } from '../services/api'
import { requestPasswordReset } from '../services/auth'

export default function ForgotPassword() {
    const [email, setEmail] = useState('')
    const [loading, setLoading] = useState(false)
    // o server responde igual exista ou não a conta, para não revelar e-mails
    const [sentMessage, setSentMessage] = useState<string | null>(null)

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        setLoading(true)
        try {
            setSentMessage(await requestPasswordReset(email.trim()))
        } catch (error) {
            toast.error(errorMessage(error))
        } finally {
            setLoading(false)
        }
    }

    return (
        <AuthCard
            title="Esqueceu a senha?"
            subtitle={
                sentMessage
                    ? undefined
                    : 'Informe o e-mail da sua conta e enviaremos um link para criar uma senha nova.'
            }
        >
            {sentMessage ? (
                <div className="border-app-border space-y-3 rounded-2xl border bg-white p-6 text-center">
                    <MailCheckIcon className="text-app-green mx-auto size-10" />
                    <p className="text-sm text-zinc-700">{sentMessage}</p>
                    <p className="text-app-text-light text-xs">
                        Não chegou? Confira a caixa de spam.
                    </p>
                </div>
            ) : (
                <form
                    onSubmit={handleSubmit}
                    className="space-y-5"
                >
                    <label className="flex flex-col gap-1 text-sm">
                        E-mail
                        <div className="relative">
                            <MailIcon className="text-app-text-light absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                            <input
                                type="email"
                                required
                                autoComplete="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="seunome@exemplo.com"
                                className="not-focus:border-app-border w-full rounded-xl border bg-white py-3 pr-4 pl-11 text-sm transition-colors"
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
                            'Enviar link'
                        )}
                    </button>
                </form>
            )}

            <p className="text-app-text-light mt-6 text-center text-sm">
                Lembrou a senha?
                <Link
                    to="/login"
                    className="ml-1 font-semibold text-orange-500 transition-colors hover:text-orange-600"
                >
                    Voltar ao login
                </Link>
            </p>
        </AuthCard>
    )
}

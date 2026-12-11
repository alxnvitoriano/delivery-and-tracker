import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { BikeIcon, Loader2Icon, LockIcon, MailIcon } from 'lucide-react'
import { heroSectionData } from '../../assets/assets'
import {
    getDeliveryPartner,
    loginDeliveryPartner,
} from '../../services/delivery'

export default function DeliveryLogin() {
    const navigate = useNavigate()
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [loading, setLoading] = useState(false)

    if (getDeliveryPartner())
        return (
            <Navigate
                to="/delivery"
                replace
            />
        )

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        setLoading(true)
        try {
            const partner = await loginDeliveryPartner(email, password)
            toast.success(`Bem-vindo, ${partner.name}!`)
            navigate('/delivery', { replace: true })
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : 'Erro ao entrar'
            )
            setLoading(false)
        }
    }

    return (
        <div className="flex min-h-screen">
            {/* Left Side */}
            <div className="bg-app-green relative hidden items-center justify-center lg:flex lg:w-1/2">
                <img
                    src={heroSectionData.hero_image}
                    alt=""
                    className="absolute inset-0 h-full bg-center object-cover opacity-10"
                />
                <div className="relative px-12 text-center">
                    <h2 className="mb-4 text-4xl font-semibold text-white">
                        Portal do Entregador Parceiro
                    </h2>
                    <p className="mx-auto max-w-sm font-serif text-xl text-white/60">
                        Acompanhe suas entregas e leve os pedidos do MucuriFood
                        até os clientes.
                    </p>
                </div>
            </div>

            {/* Right Side Form */}
            <div className="flex-center bg-app-cream flex-1 px-4 py-12">
                <div className="w-full max-w-md">
                    <div className="mb-8 text-center">
                        <Link
                            to="/"
                            className="mb-6 inline-flex items-center gap-2"
                        >
                            <BikeIcon className="text-app-green size-8" />
                            <span className="text-app-green text-2xl font-semibold">
                                MucuriFood
                            </span>
                        </Link>
                        <h1 className="text-app-green mb-2 text-2xl font-semibold">
                            Entrar como entregador
                        </h1>
                        <p className="text-app-text-light text-sm">
                            Use o e-mail e a senha cadastrados pela equipe
                            MucuriFood
                        </p>
                    </div>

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
                                    placeholder="entregador@exemplo.com"
                                    className="not-focus:border-app-border w-full rounded-xl border bg-white py-3 pr-4 pl-11 text-sm transition-colors"
                                />
                            </div>
                        </label>
                        <label className="flex flex-col gap-1 text-sm">
                            Senha
                            <div className="relative">
                                <LockIcon className="text-app-text-light absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
                                <input
                                    type="password"
                                    required
                                    autoComplete="current-password"
                                    value={password}
                                    onChange={(e) =>
                                        setPassword(e.target.value)
                                    }
                                    placeholder="********"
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
                                'Entrar'
                            )}
                        </button>
                    </form>

                    <p className="text-app-text-light mt-6 text-center text-sm">
                        É cliente?
                        <Link
                            to="/login"
                            className="ml-1 font-semibold text-orange-500 transition-colors hover:text-orange-600"
                        >
                            Entre na sua conta
                        </Link>
                    </p>
                </div>
            </div>
        </div>
    )
}

import { Suspense, useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { BikeIcon, LogOutIcon, UserRoundCogIcon } from 'lucide-react'
import RegistrationModal from '../../components/Delivery/RegistrationModal'
import RegistrationStatus from '../../components/Delivery/RegistrationStatus'
import Loading from '../../components/Loading'
import { useAuth } from '../../context/useAuth'

// Só um entregador logado chega aqui: a rota fica dentro de um ProtectedRoute (App.tsx)
export default function DeliveryLayout() {
    const navigate = useNavigate()
    const { user, logout } = useAuth()
    const [completing, setCompleting] = useState(false)
    const profile = user?.deliveryPartner
    // enquanto a loja não aprova, a situação do cadastro no lugar das entregas
    const inReview = Boolean(profile) && profile?.status !== 'APPROVED'

    const handleLogout = async () => {
        await logout()
        navigate('/delivery/login', { replace: true })
    }

    return (
        <div className="bg-app-cream min-h-screen">
            {/* Top Bar */}
            <header className="border-app-border sticky top-0 z-40 border-b bg-white">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
                    <Link
                        to="/delivery"
                        className="flex items-center gap-2"
                    >
                        <BikeIcon className="text-app-green size-6" />
                        <span className="text-app-green text-lg font-semibold">
                            MucuriFood Entregas
                        </span>
                    </Link>
                    <div className="flex items-center gap-3">
                        <Link
                            to="/account"
                            title="Minha conta"
                            className="hover:text-app-green flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-50"
                        >
                            <UserRoundCogIcon className="size-4 shrink-0" />
                            <span className="max-w-40 truncate">
                                {user?.name}
                            </span>
                            <span className="sr-only">: minha conta</span>
                        </Link>
                        <button
                            onClick={handleLogout}
                            aria-label="Sair"
                            title="Sair"
                            className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-500"
                        >
                            <LogOutIcon className="size-4" />
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                <h1 className="text-app-green mb-6 text-xl font-semibold">
                    {inReview ? 'Meu cadastro' : 'Minhas entregas'}
                </h1>
                {/* cadastrado antes de o app pedir os documentos */}
                {!inReview && profile?.cpf === null && (
                    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                        <p className="min-w-0 flex-1 basis-60">
                            Complete o seu cadastro: informe o CPF e, para
                            veículo com motor, a CNH e a placa. Você continua
                            recebendo pedidos.
                        </p>
                        <button
                            type="button"
                            onClick={() => setCompleting(true)}
                            className="rounded-xl bg-amber-800 px-4 py-2 font-medium text-white transition-colors hover:bg-amber-900"
                        >
                            Completar cadastro
                        </button>
                    </div>
                )}
                {inReview && user && profile ? (
                    <RegistrationStatus
                        user={user}
                        profile={profile}
                    />
                ) : (
                    <Suspense fallback={<Loading />}>
                        <Outlet />
                    </Suspense>
                )}
                {completing && user && (
                    <RegistrationModal
                        user={user}
                        onClose={() => setCompleting(false)}
                    />
                )}
            </main>
        </div>
    )
}

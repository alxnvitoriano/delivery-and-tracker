import { Link } from 'react-router-dom'
import { HomeIcon, StoreIcon } from 'lucide-react'
import StoreCard from '../components/StoreCard'
import Loading from '../components/Loading'
import LoadError from '../components/LoadError'
import { useRemoteData } from '../hooks/useRemoteData'
import { errorMessage } from '../services/api'
import { listShowcaseStores } from '../services/stores'

// /lojas: todas as lojas aprovadas, abertas primeiro
const Stores = () => {
    const { data, error, reload } = useRemoteData(
        'showcase-stores',
        listShowcaseStores
    )

    return (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <nav className="text-app-text-light mb-6 flex items-center gap-2 text-sm">
                <Link
                    to="/"
                    className="hover:text-app-green flex items-center gap-1"
                >
                    <HomeIcon className="size-3.5" /> Início
                </Link>
                <span>/</span>
                <span className="text-app-green font-medium">Lojas</span>
            </nav>
            <h1 className="text-app-green text-2xl font-semibold">Lojas</h1>
            <p className="text-app-text-light mt-1 mb-8 text-sm">
                Restaurantes, lanchonetes e açaiterias que entregam pelo
                MucuriFood
            </p>

            {error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar as lojas"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !data ? (
                <Loading />
            ) : data.length === 0 ? (
                <div className="py-16 text-center">
                    <StoreIcon className="text-app-border mx-auto mb-4 size-14" />
                    <p className="text-app-green text-lg font-semibold">
                        Nenhuma loja por aqui ainda
                    </p>
                    <p className="text-app-text-light mt-1 text-sm">
                        Tem uma loja?{' '}
                        <Link
                            to="/cadastrar-loja"
                            className="text-app-orange font-semibold hover:underline"
                        >
                            Inscreva a sua loja
                        </Link>
                    </p>
                </div>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {data.map((store) => (
                        <StoreCard
                            key={store.id}
                            store={store}
                        />
                    ))}
                </div>
            )}
        </div>
    )
}

export default Stores

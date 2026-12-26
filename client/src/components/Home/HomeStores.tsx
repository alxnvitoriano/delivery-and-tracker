import { Link } from 'react-router-dom'
import { ArrowRightIcon } from 'lucide-react'
import StoreCard from '../StoreCard'
import Loading from '../Loading'
import LoadError from '../LoadError'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { listShowcaseStores } from '../../services/stores'

// quantas lojas a Home mostra; o resto fica em /lojas
const HOME_STORES = 6

// As lanchonetes da cidade, abertas primeiro
const HomeStores = () => {
    const { data, error, reload } = useRemoteData(
        'showcase-stores',
        listShowcaseStores
    )

    // sem nenhuma loja aprovada, a seção não aparece
    if (data?.length === 0) return null

    return (
        <section className="pt-6 pb-16">
            <div className="mb-8 flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-semibold">Lojas</h2>
                    <p className="text-app-text-light mt-1 text-sm">
                        Escolha onde pedir hoje
                    </p>
                </div>
                {data && data.length > HOME_STORES && (
                    <Link
                        className="text-app-orange hover:text-app-orange-dark flex items-center gap-1 text-sm font-semibold transition-colors"
                        to="/lojas"
                    >
                        Ver todas <ArrowRightIcon className="size-4" />
                    </Link>
                )}
            </div>
            {error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar as lojas"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !data ? (
                <Loading />
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {data.slice(0, HOME_STORES).map((store) => (
                        <StoreCard
                            key={store.id}
                            store={store}
                        />
                    ))}
                </div>
            )}
        </section>
    )
}

export default HomeStores

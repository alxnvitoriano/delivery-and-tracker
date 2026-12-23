import { useSearchParams } from 'react-router-dom'
import { Zap } from 'lucide-react'
import Loading from '../components/Loading'
import LoadError from '../components/LoadError'
import Pagination from '../components/Pagination'
import ProductCard from '../components/ProductCard'
import { useRemoteData } from '../hooks/useRemoteData'
import { errorMessage } from '../services/api'
import { listProducts, type ProductQuery } from '../services/products'

// múltiplo de 2, 4 e 5: as linhas da grade ficam completas na maioria das telas
const PAGE_SIZE = 20

// Produtos em promoção (com preço "de") e disponíveis
const FlashDeals = () => {
    const [searchParams, setSearchParams] = useSearchParams()
    // de 1 a 10.000, o limite da API
    const page = Math.min(
        10_000,
        Math.max(1, Math.floor(Number(searchParams.get('page'))) || 1)
    )

    const query: ProductQuery = {
        onSale: true,
        available: true,
        page,
        limit: PAGE_SIZE,
    }
    const { data, error, reload } = useRemoteData(
        JSON.stringify(query),
        (signal) => listProducts(query, signal)
    )

    const goToPage = (target: number) => {
        setSearchParams(target > 1 ? { page: String(target) } : {})
        window.scrollTo(0, 0)
    }

    return (
        <div className="bg-app-cream min-h-screen">
            {/* BANNER */}
            <div className="from-app-orange to-app-orange-dark bg-linear-to-r py-10 text-white">
                <div className="mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-8">
                    <div className="flex-center mb-3 gap-2">
                        <Zap className="size-6 fill-white" />
                        <h1 className="text-3xl font-semibold">
                            Ofertas Relâmpago
                        </h1>
                        <Zap className="size-6 fill-white" />
                    </div>
                    <p className="mx-auto max-w-md text-white/80">
                        Ofertas limitadas para os seus produtos favoritos.
                    </p>
                </div>
            </div>

            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                {error !== undefined ? (
                    <LoadError
                        title="Não foi possível carregar as ofertas"
                        message={errorMessage(error)}
                        onRetry={reload}
                    />
                ) : !data ? (
                    <Loading />
                ) : data.items.length === 0 ? (
                    <div className="py-16 text-center">
                        <Zap className="text-app-border mx-auto mb-4 size-16" />
                        <h2 className="text-app-green mb-2 text-lg font-semibold">
                            Nenhuma oferta no momento.
                        </h2>
                        <p className="text-app-text-light text-sm">
                            Volte em breve para ofertas incríveis!
                        </p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                            {data.items.map((product) => (
                                <ProductCard
                                    key={product.id}
                                    product={product}
                                />
                            ))}
                        </div>
                        <Pagination
                            page={page}
                            totalPages={Math.ceil(data.total / PAGE_SIZE)}
                            onChange={goToPage}
                        />
                    </>
                )}
            </div>
        </div>
    )
}

export default FlashDeals

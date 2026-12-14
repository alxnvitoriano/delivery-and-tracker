import { Link } from 'react-router-dom'
import { ArrowRightIcon } from 'lucide-react'
import ProductCard from '../ProductCard'
import Loading from '../Loading'
import LoadError from '../LoadError'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { listProducts, type ProductQuery } from '../../services/products'

const QUERY: ProductQuery = { sort: 'rating', inStock: true, limit: 10 }

const PopularProducts = () => {
    const { data, error, reload } = useRemoteData(
        'popular-products',
        (signal) => listProducts(QUERY, signal)
    )

    // loja sem produtos com estoque: a seção não aparece
    if (data?.items.length === 0) return null

    return (
        <section className="pb-16">
            <div className="mx-auto max-w-7xl">
                <div className="mb-8 flex items-center justify-between">
                    <div>
                        <h2 className="text-2xl font-semibold">
                            Produtos populares
                        </h2>
                        <p className="text-app-text-light mt-1 text-sm">
                            Produtos mais bem avaliados da semana
                        </p>
                    </div>
                    <Link
                        className="text-app-orange hover:text-app-orange-dark flex items-center gap-1 text-sm font-semibold transition-colors"
                        to="/products"
                    >
                        Visualizar tudo <ArrowRightIcon className="size-4" />
                    </Link>
                </div>
                {error !== undefined ? (
                    <LoadError
                        title="Não foi possível carregar os produtos"
                        message={errorMessage(error)}
                        onRetry={reload}
                    />
                ) : !data ? (
                    <Loading />
                ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:gap-8">
                        {data.items.map((product) => (
                            <ProductCard
                                key={product.id}
                                product={product}
                            />
                        ))}
                    </div>
                )}
            </div>
        </section>
    )
}

export default PopularProducts

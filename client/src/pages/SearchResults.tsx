import { Link, useSearchParams } from 'react-router-dom'
import {
    ChevronDownIcon,
    HomeIcon,
    SearchIcon,
    SearchXIcon,
} from 'lucide-react'
import { categoriesData } from '../assets/assets'
import { useRemoteData } from '../hooks/useRemoteData'
import { errorMessage } from '../services/api'
import {
    MAX_PAGE_LIMIT,
    listProducts,
    type ProductQuery,
} from '../services/products'
import {
    SORT_OPTIONS,
    hasSearchTerms,
    parseSort,
    rankByRelevance,
    toApiSort,
} from '../utils/search'
import ProductCard from '../components/ProductCard'
import Loading from '../components/Loading'
import LoadError from '../components/LoadError'
import HomeCategories from '../components/Home/HomeCategories'
import PopularProducts from '../components/Home/PopularProducts'
import CategoryChips from '../components/Search/CategoryChips'
import SearchEmptyState from '../components/Search/SearchEmptyState'

// tamanho máximo da busca aceito pela API
const MAX_QUERY_LENGTH = 100

const formatCount = (count: number) =>
    `${count} ${count === 1 ? 'produto encontrado' : 'produtos encontrados'}`

const SearchResults = () => {
    const [searchParams, setSearchParams] = useSearchParams()
    const query = (searchParams.get('q') ?? '')
        .trim()
        .slice(0, MAX_QUERY_LENGTH)
    const category = searchParams.get('category') ?? ''
    const sort = parseSort(searchParams.get('sort'))
    // "!!!" não tem o que buscar: nem chega à API
    const searchable = hasSearchTerms(query)

    // Uma página só, com o máximo da API: os chips de categoria contam e
    // filtram esses resultados, e a relevância é calculada aqui no front.
    // Produto em falta fica fora, como na listagem de produtos.
    const apiQuery: ProductQuery = {
        search: query,
        available: true,
        sort: toApiSort(sort),
        limit: MAX_PAGE_LIMIT,
    }
    const { data, error, loading, reload } = useRemoteData(
        searchable ? JSON.stringify(apiQuery) : null,
        (signal) => listProducts(apiQuery, signal)
    )

    const found = data?.items ?? []
    const matches =
        sort === '' ? rankByRelevance(found, query, categoriesData) : found
    const results = category
        ? matches.filter((p) => p.category === category)
        : matches
    // a API achou mais do que cabe numa página
    const hiddenCount = data ? data.total - data.items.length : 0

    // só as categorias que têm resultado para esta busca
    const categoryOptions = [
        { slug: '', name: 'Todas', count: matches.length },
        ...categoriesData
            .map((cat) => ({
                slug: cat.slug,
                name: cat.name,
                count: matches.filter((p) => p.category === cat.slug).length,
            }))
            .filter((cat) => cat.count > 0),
    ]
    const showCategoryChips = categoryOptions.length > 2 || Boolean(category)
    const activeCategory = categoriesData.find((cat) => cat.slug === category)

    const updateParam = (key: 'category' | 'sort', value: string) => {
        const next = new URLSearchParams(searchParams)
        if (value) next.set(key, value)
        else next.delete(key)
        setSearchParams(next)
    }

    const renderContent = () => {
        if (!query) {
            return (
                <>
                    <SearchEmptyState
                        icon={SearchIcon}
                        title="O que você está procurando?"
                        description='Busque pelo nome do produto ou por uma categoria, como "lanchonetes" ou "açaiterias".'
                    />
                    <HomeCategories />
                    <PopularProducts />
                </>
            )
        }
        if (loading) return <Loading />
        if (error !== undefined) {
            return (
                <LoadError
                    title="Não foi possível buscar os produtos"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            )
        }
        if (matches.length === 0) {
            return (
                <>
                    <SearchEmptyState
                        icon={SearchXIcon}
                        title={<>Nenhum resultado para “{query}”</>}
                        description="Confira se o nome está escrito corretamente ou tente um termo mais geral."
                    >
                        <Link
                            to="/products"
                            className="bg-app-green hover:bg-app-green-light inline-block rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
                        >
                            Ver todos os produtos
                        </Link>
                    </SearchEmptyState>
                    <HomeCategories />
                    <PopularProducts />
                </>
            )
        }
        return (
            <>
                {/* HEADER */}
                <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h1 className="text-app-green text-2xl font-semibold break-words">
                            Resultados para{' '}
                            <span className="text-app-orange">“{query}”</span>
                        </h1>
                        <p className="text-app-text-light mt-0.5 text-sm">
                            {formatCount(results.length)}
                            {activeCategory && ` em ${activeCategory.name}`}
                        </p>
                        {hiddenCount > 0 && (
                            <p className="text-app-text-light mt-0.5 text-xs">
                                Há mais {hiddenCount} resultado
                                {hiddenCount === 1 ? '' : 's'}. Use mais
                                palavras para refinar a busca.
                            </p>
                        )}
                    </div>

                    {/* SORT */}
                    <div className="relative self-start sm:self-auto">
                        <label
                            htmlFor="search-sort"
                            className="sr-only"
                        >
                            Ordenar resultados
                        </label>
                        <select
                            id="search-sort"
                            value={sort}
                            onChange={(e) =>
                                updateParam('sort', e.target.value)
                            }
                            className="border-app-border focus:border-app-green cursor-pointer appearance-none rounded-xl border bg-white py-2 pr-8 pl-3 text-sm outline-none"
                        >
                            {SORT_OPTIONS.map((option) => (
                                <option
                                    key={option.value}
                                    value={option.value}
                                >
                                    {option.label}
                                </option>
                            ))}
                        </select>
                        <ChevronDownIcon className="text-app-text-light pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2" />
                    </div>
                </div>

                {showCategoryChips && (
                    <CategoryChips
                        options={categoryOptions}
                        active={category}
                        onSelect={(slug) => updateParam('category', slug)}
                    />
                )}

                {/* PRODUCT GRID */}
                {results.length === 0 ? (
                    <div className="py-16 text-center">
                        <p className="text-app-text-light mb-4 text-sm">
                            Nenhum produto
                            {activeCategory &&
                                ` de ${activeCategory.name}`}{' '}
                            corresponde a esta busca.
                        </p>
                        <button
                            type="button"
                            onClick={() => updateParam('category', '')}
                            className="bg-app-green hover:bg-app-green-light rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
                        >
                            Ver todas as categorias
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 xl:gap-6">
                        {results.map((product) => (
                            <ProductCard
                                key={product.id}
                                product={product}
                            />
                        ))}
                    </div>
                )}
            </>
        )
    }

    return (
        <div className="bg-app-cream min-h-screen">
            <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                {/* BREADCRUMB */}
                <nav
                    aria-label="Navegação estrutural"
                    className="text-app-text-light mb-6 flex items-center gap-2 text-sm"
                >
                    <Link
                        to="/"
                        aria-label="Início"
                        className="hover:text-app-green transition-colors"
                    >
                        <HomeIcon className="size-4" />
                    </Link>
                    <span>/</span>
                    <span className="text-app-green font-medium">Busca</span>
                </nav>

                {renderContent()}
            </div>
        </div>
    )
}

export default SearchResults

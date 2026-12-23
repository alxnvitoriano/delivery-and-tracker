import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
    ChevronDownIcon,
    HomeIcon,
    SlidersHorizontalIcon,
    XIcon,
} from 'lucide-react'
import { categoriesData } from '../assets/assets'
import ProductCard from '../components/ProductCard'
import FilterPanel from '../components/FilterPanel'
import Loading from '../components/Loading'
import LoadError from '../components/LoadError'
import Pagination from '../components/Pagination'
import { useRemoteData } from '../hooks/useRemoteData'
import { errorMessage } from '../services/api'
import {
    listProducts,
    type ProductQuery,
    type ProductSort,
} from '../services/products'
import { getCategoryName, isCategorySlug } from '../utils/categories'
import { parsePrice } from '../utils/pricing'

// múltiplo de 2, 3 e 4: as linhas da grade ficam completas em qualquer tela
const PAGE_SIZE = 24
// limites da API para o filtro de preço e para o número da página
const MAX_PRICE_FILTER = 100_000
const MAX_PAGE = 10_000

const SORT_OPTIONS: { value: ProductSort; label: string }[] = [
    { value: 'newest', label: 'Novidades' },
    { value: 'price_asc', label: 'Preço: Menor → Maior' },
    { value: 'price_desc', label: 'Preço: Maior → Menor' },
    { value: 'rating', label: 'Maiores avaliações' },
    { value: 'name', label: 'A → Z' },
]

const parseSort = (value: string | null): ProductSort =>
    SORT_OPTIONS.find((option) => option.value === value)?.value ?? 'newest'

const parsePage = (value: string | null) =>
    Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(value)) || 1))

// preço digitado no filtro, no formato da API ("10.5"); null = inválido
const toPriceParam = (value: string): string | null | undefined => {
    if (!value.trim()) return undefined
    const price = parsePrice(value)
    if (!Number.isFinite(price) || price < 0 || price > MAX_PRICE_FILTER)
        return null
    return String(Math.round(price * 100) / 100)
}

// Faixa de preço inválida não vai para a API: o painel mostra o aviso
const readPriceFilter = (minText: string, maxText: string) => {
    const minPrice = toPriceParam(minText)
    const maxPrice = toPriceParam(maxText)
    if (minPrice === null || maxPrice === null)
        return { error: 'Use valores entre 0 e 100.000.' }
    if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice))
        return { error: 'O mínimo deve ser menor que o máximo.' }
    return { minPrice, maxPrice }
}

const formatCount = (count: number) =>
    `${count} ${count === 1 ? 'produto encontrado' : 'produtos encontrados'}`

const Products = () => {
    const [searchParams, setSearchParams] = useSearchParams()
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

    const categoryParam = searchParams.get('category') ?? ''
    const category = isCategorySlug(categoryParam) ? categoryParam : ''
    const organic = searchParams.get('organic') === 'true'
    const sort = parseSort(searchParams.get('sort'))
    const page = parsePage(searchParams.get('page'))
    const minPrice = searchParams.get('minPrice') ?? ''
    const maxPrice = searchParams.get('maxPrice') ?? ''
    const price = readPriceFilter(minPrice, maxPrice)

    // a loja mostra só o que está disponível
    const query: ProductQuery = {
        category: category || undefined,
        organic: organic || undefined,
        minPrice: price.minPrice,
        maxPrice: price.maxPrice,
        available: true,
        sort,
        page,
        limit: PAGE_SIZE,
    }
    const { data, error, loading, lastData, reload } = useRemoteData(
        JSON.stringify(query),
        (signal) => listProducts(query, signal)
    )
    // enquanto a próxima consulta chega, a anterior fica visível e esmaecida
    const result = data ?? lastData
    const totalPages = result ? Math.ceil(result.total / PAGE_SIZE) : 0

    // o preço é digitado tecla a tecla: substitui a entrada do histórico
    const updateFilter = (key: string, value: string) => {
        const next = new URLSearchParams(searchParams)
        if (value) next.set(key, value)
        else next.delete(key)
        if (key !== 'page') next.delete('page')
        setSearchParams(next, {
            replace: key === 'minPrice' || key === 'maxPrice',
        })
    }

    const goToPage = (target: number) => {
        updateFilter('page', target > 1 ? String(target) : '')
        window.scrollTo(0, 0)
    }

    const clearFilters = () => setSearchParams({})

    const title = category ? getCategoryName(category) : 'Todos os produtos'
    const hasFilters = Boolean(category || organic || minPrice || maxPrice)

    const filterPanel = (
        <FilterPanel
            categories={categoriesData}
            category={category}
            organic={organic}
            minPrice={minPrice}
            maxPrice={maxPrice}
            priceError={price.error}
            updateFilter={updateFilter}
            clearFilters={clearFilters}
            hasFilters={hasFilters}
        />
    )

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
                    <span className="text-app-green font-medium">{title}</span>
                </nav>

                <div className="flex gap-8 xl:gap-10">
                    {/* SIDEBAR - DESKTOP */}
                    <aside className="hidden w-64 shrink-0 lg:block">
                        <div className="sticky top-24 rounded-2xl bg-white p-4">
                            {filterPanel}
                        </div>
                    </aside>

                    {/* MAIN CONTENT */}
                    <main className="flex-1">
                        {/* HEADER */}
                        <div className="mb-6 flex items-center justify-between">
                            <div>
                                <h1 className="text-app-green text-2xl font-semibold">
                                    {title}
                                </h1>
                                <p className="text-app-text-light mt-0.5 text-sm">
                                    {result
                                        ? formatCount(result.total)
                                        : 'Carregando produtos...'}
                                </p>
                            </div>
                            <div className="flex flex-col gap-3 lg:items-center">
                                {/* MOBILE FILTER TOGGLE */}
                                <button
                                    type="button"
                                    onClick={() => setMobileFiltersOpen(true)}
                                    className="border-app-border hover:bg-app-cream flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm transition-colors lg:hidden"
                                >
                                    <SlidersHorizontalIcon className="size-4" />{' '}
                                    Filtros
                                </button>
                                {/* SORT */}
                                <div className="relative">
                                    <label
                                        htmlFor="products-sort"
                                        className="sr-only"
                                    >
                                        Ordenar produtos
                                    </label>
                                    <select
                                        id="products-sort"
                                        value={sort}
                                        onChange={(e) =>
                                            updateFilter(
                                                'sort',
                                                e.target.value === 'newest'
                                                    ? ''
                                                    : e.target.value
                                            )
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
                                    <ChevronDownIcon className="text-app-text-light pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2" />
                                </div>
                            </div>
                        </div>

                        {/* PRODUCT GRID */}
                        {error !== undefined ? (
                            <LoadError
                                title="Não foi possível carregar os produtos"
                                message={errorMessage(error)}
                                onRetry={reload}
                            />
                        ) : !result ? (
                            <Loading />
                        ) : result.items.length === 0 ? (
                            <div className="py-16 text-center">
                                <p className="text-app-green mb-2 text-lg font-semibold">
                                    Nenhum produto encontrado.
                                </p>
                                {hasFilters ? (
                                    <>
                                        <p className="text-app-text-light mb-4 text-sm">
                                            Ajuste os filtros ou busque por
                                            outros produtos.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={clearFilters}
                                            className="bg-app-green hover:bg-app-green-light rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
                                        >
                                            Limpar filtros
                                        </button>
                                    </>
                                ) : (
                                    <p className="text-app-text-light text-sm">
                                        Volte em breve para ver as novidades.
                                    </p>
                                )}
                            </div>
                        ) : (
                            <div
                                aria-busy={loading}
                                className={`grid grid-cols-2 gap-4 transition-opacity sm:grid-cols-3 lg:grid-cols-4 xl:gap-8 ${loading ? 'opacity-60' : ''}`}
                            >
                                {result.items.map((product) => (
                                    <ProductCard
                                        key={product.id}
                                        product={product}
                                    />
                                ))}
                            </div>
                        )}

                        {/* PAGINATION */}
                        {error === undefined && (
                            <Pagination
                                page={page}
                                totalPages={totalPages}
                                onChange={goToPage}
                            />
                        )}
                    </main>
                </div>
            </div>

            {/* MOBILE FILTERS MODAL */}
            {mobileFiltersOpen && (
                <>
                    <div
                        onClick={() => setMobileFiltersOpen(false)}
                        className="fixed inset-0 z-50 bg-black/40"
                    />

                    <div className="animate-slide-in-up fixed right-0 bottom-0 left-0 z-50 max-h-[80vh] overflow-y-auto rounded-t-2xl bg-white">
                        <div className="border-app-border flex items-center justify-between border-b p-4">
                            <h3 className="text-app-green text-lg font-semibold">
                                Filtros
                            </h3>
                            <button
                                type="button"
                                aria-label="Fechar filtros"
                                onClick={() => setMobileFiltersOpen(false)}
                                className="hover:bg-app-cream rounded-lg p-2"
                            >
                                <XIcon className="size-5" />
                            </button>
                        </div>

                        <div className="p-4">{filterPanel}</div>
                    </div>
                </>
            )}
        </div>
    )
}

export default Products

import { Link, useSearchParams } from 'react-router-dom'
import {
    ChevronDownIcon,
    HomeIcon,
    SearchIcon,
    SearchXIcon,
} from 'lucide-react'
import type { Product } from '../types'
import { categoriesData, dummyProducts } from '../assets/assets'
import {
    SORT_OPTIONS,
    parseSort,
    searchProducts,
    sortProducts,
} from '../utils/search'
import ProductCard from '../components/ProductCard'
import HomeCategories from '../components/Home/HomeCategories'
import PopularProducts from '../components/Home/PopularProducts'
import CategoryChips from '../components/Search/CategoryChips'
import SearchEmptyState from '../components/Search/SearchEmptyState'

// produtos sem estoque ficam fora da busca, como na listagem de produtos
const AVAILABLE_PRODUCTS: Product[] = dummyProducts.filter((p) => p.stock > 0)

const formatCount = (count: number) =>
    `${count} ${count === 1 ? 'produto encontrado' : 'produtos encontrados'}`

const SearchResults = () => {
    const [searchParams, setSearchParams] = useSearchParams()
    const query = searchParams.get('q')?.trim() ?? ''
    const category = searchParams.get('category') ?? ''
    const sort = parseSort(searchParams.get('sort'))

    const matches = searchProducts(AVAILABLE_PRODUCTS, query, categoriesData)
    const results = sortProducts(
        category ? matches.filter((p) => p.category === category) : matches,
        sort
    )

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

                {!query ? (
                    <>
                        <SearchEmptyState
                            icon={SearchIcon}
                            title="O que você está procurando?"
                            description='Busque pelo nome do produto ou por uma categoria, como "pão", "frutas" ou "bebidas".'
                        />
                        <HomeCategories />
                        <PopularProducts />
                    </>
                ) : matches.length === 0 ? (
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
                ) : (
                    <>
                        {/* HEADER */}
                        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                            <div>
                                <h1 className="text-app-green text-2xl font-semibold break-words">
                                    Resultados para{' '}
                                    <span className="text-app-orange">
                                        “{query}”
                                    </span>
                                </h1>
                                <p className="text-app-text-light mt-0.5 text-sm">
                                    {formatCount(results.length)}
                                    {activeCategory &&
                                        ` em ${activeCategory.name}`}
                                </p>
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
                                onSelect={(slug) =>
                                    updateParam('category', slug)
                                }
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
                                        key={product._id}
                                        product={product}
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    )
}

export default SearchResults

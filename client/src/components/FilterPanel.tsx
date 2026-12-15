import type { Category } from '../types'

interface FilterPanelProps {
    categories: Pick<Category, 'slug' | 'name'>[]
    category: string
    organic: boolean
    minPrice: string
    maxPrice: string
    // faixa de preço que não pôde ir para a API
    priceError?: string
    updateFilter: (key: string, value: string) => void
    clearFilters: () => void
    hasFilters: boolean
}

const FilterPanel = ({
    categories,
    category,
    organic,
    minPrice,
    maxPrice,
    priceError,
    updateFilter,
    clearFilters,
    hasFilters,
}: FilterPanelProps) => {
    const categoriesWithAll = [
        { slug: '', name: 'Todas as categorias' },
        ...categories,
    ]

    return (
        <div className="space-y-6">
            {/* CATEGORIES */}
            <div>
                <h3 className="text-app-green mb-3 text-sm font-semibold">
                    Categorias
                </h3>
                <div className="space-y-1.5">
                    {categoriesWithAll.map((cat) => (
                        <button
                            key={cat.slug}
                            type="button"
                            aria-pressed={category === cat.slug}
                            onClick={() => updateFilter('category', cat.slug)}
                            className={`block w-full rounded-md px-3 py-2 text-left text-sm transition-all ${category === cat.slug ? 'bg-app-green text-white' : 'text-app-text-light hover:bg-app-cream'}`}
                        >
                            {cat.name}
                        </button>
                    ))}
                </div>
            </div>
            {/* PRICE RANGE */}
            <div>
                <h3 className="text-app-green mb-3 text-sm font-semibold">
                    Limite de valor
                </h3>
                <div className="flex items-center gap-2">
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        aria-label="Preço mínimo"
                        aria-invalid={Boolean(priceError)}
                        placeholder="Min"
                        value={minPrice}
                        onChange={(e) =>
                            updateFilter('minPrice', e.target.value)
                        }
                        className="not-focus:border-app-border w-full rounded-lg border bg-white px-3 py-2 text-sm"
                    />
                    <span className="text-app-text-light">-</span>
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        aria-label="Preço máximo"
                        aria-invalid={Boolean(priceError)}
                        placeholder="Max"
                        value={maxPrice}
                        onChange={(e) =>
                            updateFilter('maxPrice', e.target.value)
                        }
                        className="not-focus:border-app-border w-full rounded-lg border bg-white px-3 py-2 text-sm"
                    />
                </div>
                {priceError && (
                    <p
                        role="alert"
                        className="text-app-error mt-2 text-xs"
                    >
                        {priceError}
                    </p>
                )}
            </div>
            {/* ORGANIC */}
            <label className="text-app-green flex cursor-pointer items-center gap-3 text-sm font-medium">
                <input
                    type="checkbox"
                    checked={organic}
                    onChange={(e) =>
                        updateFilter('organic', e.target.checked ? 'true' : '')
                    }
                    className="text-app-green focus:ring-app-green size-4 cursor-pointer rounded border-zinc-300"
                />
                Só orgânicos
            </label>

            {hasFilters && (
                <button
                    type="button"
                    onClick={clearFilters}
                    className="text-app-error w-full rounded-lg py-2 text-sm font-medium transition-colors hover:bg-red-50"
                >
                    Limpar todos os filtros
                </button>
            )}
        </div>
    )
}

export default FilterPanel

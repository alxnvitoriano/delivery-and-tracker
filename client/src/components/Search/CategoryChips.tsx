interface CategoryOption {
    slug: string
    name: string
    count: number
}

interface Props {
    options: CategoryOption[]
    active: string
    onSelect: (slug: string) => void
}

const CategoryChips = ({ options, active, onSelect }: Props) => {
    return (
        <div
            role="group"
            aria-label="Filtrar resultados por categoria"
            className="no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
        >
            {options.map((option) => {
                const isActive = option.slug === active
                return (
                    <button
                        key={option.slug}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => onSelect(option.slug)}
                        className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${isActive ? 'border-app-green bg-app-green text-white' : 'border-app-border hover:border-app-green/40 hover:text-app-green bg-white text-zinc-600'}`}
                    >
                        {option.name}
                        <span
                            className={`text-xs ${isActive ? 'text-white/70' : 'text-zinc-400'}`}
                        >
                            {option.count}
                        </span>
                    </button>
                )
            })}
        </div>
    )
}

export default CategoryChips

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'

interface Props {
    page: number
    totalPages: number
    onChange: (page: number) => void
    // espaço em volta; o padrão é o das páginas da loja
    className?: string
}

// A primeira, a última e as vizinhas da atual; null marca um intervalo ("…")
const visiblePages = (page: number, totalPages: number) => {
    const pages = [...new Set([1, page - 1, page, page + 1, totalPages])]
        .filter((p) => p >= 1 && p <= totalPages)
        .sort((a, b) => a - b)
    return pages.flatMap((p, i) =>
        i > 0 && p - pages[i - 1] > 1 ? [null, p] : [p]
    )
}

const arrowClass =
    'flex-center size-9 rounded-lg bg-white text-app-text-light transition-colors hover:bg-app-cream disabled:cursor-not-allowed disabled:opacity-40'

const Pagination = ({
    page,
    totalPages,
    onChange,
    className = 'mt-16',
}: Props) => {
    if (totalPages <= 1) return null

    return (
        <nav
            aria-label="Paginação"
            className={`flex-center gap-2 ${className}`}
        >
            <button
                type="button"
                aria-label="Página anterior"
                disabled={page <= 1}
                onClick={() => onChange(page - 1)}
                className={arrowClass}
            >
                <ChevronLeftIcon className="size-4" />
            </button>
            {visiblePages(page, totalPages).map((p, i) =>
                p === null ? (
                    <span
                        key={`gap-${i}`}
                        className="text-app-text-light px-1"
                    >
                        …
                    </span>
                ) : (
                    <button
                        key={p}
                        type="button"
                        aria-current={p === page ? 'page' : undefined}
                        onClick={() => onChange(p)}
                        className={`size-9 rounded-lg text-sm font-medium transition-colors ${p === page ? 'bg-app-green text-white' : 'text-app-text-light hover:bg-app-cream bg-white'}`}
                    >
                        {p}
                    </button>
                )
            )}
            <button
                type="button"
                aria-label="Próxima página"
                disabled={page >= totalPages}
                onClick={() => onChange(page + 1)}
                className={arrowClass}
            >
                <ChevronRightIcon className="size-4" />
            </button>
        </nav>
    )
}

export default Pagination

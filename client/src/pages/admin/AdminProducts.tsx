import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { EditIcon, EyeIcon, EyeOffIcon, PlusIcon } from 'lucide-react'
import type { Product } from '../../types'
import Loading from '../../components/Loading'
import LoadError from '../../components/LoadError'
import Pagination from '../../components/Pagination'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import {
    listProducts,
    updateProduct,
    type ProductInput,
    type ProductQuery,
} from '../../services/products'
import { formatPrice } from '../../utils/pricing'

const PAGE_SIZE = 50

const actionClass =
    'rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors disabled:cursor-not-allowed disabled:opacity-40'

const badgeClass = 'rounded-full px-2.5 py-1 text-xs font-semibold'

// Partes de um produto, usadas na tabela (telas largas) e no cartão (celular e tablet)

function ProductSummary({ product }: { product: Product }) {
    return (
        <div className="flex min-w-0 items-center gap-3">
            <img
                src={product.image}
                alt=""
                className={`bg-app-cream size-12 shrink-0 rounded-lg object-contain p-1 ${product.isActive ? '' : 'opacity-50'}`}
            />
            <div className="min-w-0">
                <p className="truncate font-semibold text-zinc-900">
                    {product.name}
                </p>
                <p className="text-xs text-zinc-500">{product.unit}</p>
            </div>
        </div>
    )
}

function ProductPrice({ product }: { product: Product }) {
    return (
        <div>
            <p className="font-medium">{formatPrice(product.price)}</p>
            {product.originalPrice !== null && (
                <p className="text-xs text-zinc-400 line-through">
                    {formatPrice(product.originalPrice)}
                </p>
            )}
        </div>
    )
}

interface AvailabilitySwitchProps {
    product: Product
    busy: boolean
    onToggle: () => void
}

// Faltou o produto? A loja desliga aqui e liga de novo quando ele voltar.
function AvailabilitySwitch({
    product,
    busy,
    onToggle,
}: AvailabilitySwitchProps) {
    const { isAvailable } = product
    return (
        <button
            type="button"
            role="switch"
            aria-checked={isAvailable}
            aria-label={`${product.name} disponível`}
            onClick={onToggle}
            disabled={busy}
            className="flex items-center gap-2 text-xs font-semibold disabled:opacity-60"
        >
            <span
                aria-hidden
                className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${isAvailable ? 'bg-green-600' : 'bg-zinc-400'}`}
            >
                <span
                    className={`size-5 rounded-full bg-white shadow transition-transform ${isAvailable ? 'translate-x-5' : ''}`}
                />
            </span>
            <span className={isAvailable ? 'text-green-700' : 'text-red-700'}>
                {isAvailable ? 'Disponível' : 'Indisponível'}
            </span>
        </button>
    )
}

function VisibilityBadge({ isActive }: { isActive: boolean }) {
    return isActive ? (
        <span className={`${badgeClass} bg-green-100 text-green-700`}>
            Na loja
        </span>
    ) : (
        <span className={`${badgeClass} bg-zinc-200 text-zinc-600`}>
            Oculto
        </span>
    )
}

interface ProductActionsProps {
    product: Product
    busy: boolean
    onToggleVisibility: () => void
}

function ProductActions({
    product,
    busy,
    onToggleVisibility,
}: ProductActionsProps) {
    const { base } = usePanelStore()
    return (
        <div className="flex items-center justify-end gap-2">
            <Link
                to={`${base}/products/${product.id}/edit`}
                aria-label={`Editar ${product.name}`}
                title="Editar"
                className="hover:text-app-orange rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-orange-50"
            >
                <EditIcon className="size-4" />
            </Link>
            <button
                type="button"
                onClick={onToggleVisibility}
                disabled={busy}
                aria-label={
                    product.isActive
                        ? `Ocultar ${product.name} da loja`
                        : `Mostrar ${product.name} na loja`
                }
                title={product.isActive ? 'Ocultar da loja' : 'Mostrar na loja'}
                className={`${actionClass} hover:text-app-green hover:bg-green-50`}
            >
                {product.isActive ? (
                    <EyeOffIcon className="size-4" />
                ) : (
                    <EyeIcon className="size-4" />
                )}
            </button>
        </div>
    )
}

export default function AdminProducts() {
    const [searchParams, setSearchParams] = useSearchParams()
    const page = Math.min(
        10_000,
        Math.max(1, Math.floor(Number(searchParams.get('page'))) || 1)
    )

    const { base, storeId } = usePanelStore()
    // o painel vê também os ocultos da loja, em ordem alfabética
    const query: ProductQuery = {
        storeId,
        includeHidden: true,
        sort: 'name',
        page,
        limit: PAGE_SIZE,
    }
    const { data, error, reload, mutate } = useRemoteData(
        JSON.stringify(query),
        (signal) => listProducts(query, signal)
    )
    // produto com uma alteração em andamento na API
    const [busyId, setBusyId] = useState<string | null>(null)

    const saveChange = async (
        product: Product,
        changes: Partial<ProductInput>,
        successMessage: string
    ) => {
        setBusyId(product.id)
        try {
            const updated = await updateProduct(product.id, changes)
            mutate((current) => ({
                ...current,
                items: current.items.map((p) =>
                    p.id === updated.id ? updated : p
                ),
            }))
            toast.success(successMessage)
        } catch (err) {
            toast.error(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    // sem confirmação: dá para desfazer no mesmo botão
    const handleToggleAvailability = (product: Product) => {
        const available = !product.isAvailable
        void saveChange(
            product,
            { isAvailable: available },
            available
                ? `"${product.name}" disponível para pedidos`
                : `"${product.name}" indisponível: os clientes não podem pedir`
        )
    }

    // ocultar não apaga: o produto sai da loja e pode voltar depois
    const handleToggleVisibility = (product: Product) => {
        const hide = product.isActive
        if (
            hide &&
            !window.confirm(
                `Ocultar "${product.name}" da loja? Ele continua cadastrado e pode voltar depois.`
            )
        )
            return
        void saveChange(
            product,
            { isActive: !hide },
            hide
                ? `"${product.name}" oculto da loja`
                : `"${product.name}" voltou para a loja`
        )
    }

    const goToPage = (target: number) => {
        setSearchParams(target > 1 ? { page: String(target) } : {})
        window.scrollTo(0, 0)
    }

    const actionsFor = (product: Product) => (
        <ProductActions
            product={product}
            busy={busyId === product.id}
            onToggleVisibility={() => handleToggleVisibility(product)}
        />
    )

    const availabilityOf = (product: Product) => (
        <AvailabilitySwitch
            product={product}
            busy={busyId === product.id}
            onToggle={() => handleToggleAvailability(product)}
        />
    )

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="border-app-border flex flex-wrap items-center justify-between gap-4 border-b px-6 py-5">
                <div>
                    <h1 className="text-xl font-semibold text-zinc-900">
                        Produtos
                    </h1>
                    <p className="text-app-text-light text-sm">
                        {data
                            ? `${data.total} cadastrado${data.total === 1 ? '' : 's'}`
                            : 'Carregando...'}
                    </p>
                </div>
                <Link
                    to={`${base}/products/new`}
                    className="bg-app-green flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-950"
                >
                    <PlusIcon className="size-4" /> Novo produto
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
                <>
                    {data.items.length === 0 ? (
                        <p className="px-6 py-8 text-center text-sm text-zinc-500">
                            Nenhum produto cadastrado.
                        </p>
                    ) : (
                        <>
                            {/* celular e tablet: um cartão por produto */}
                            <ul className="divide-app-border divide-y xl:hidden">
                                {data.items.map((product) => (
                                    <li
                                        key={product.id}
                                        className={`space-y-3 px-4 py-4 sm:px-6 ${product.isActive ? '' : 'bg-zinc-50/70'}`}
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <ProductSummary product={product} />
                                            <div className="shrink-0 text-right text-sm">
                                                <ProductPrice
                                                    product={product}
                                                />
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div className="flex flex-wrap items-center gap-3">
                                                {availabilityOf(product)}
                                                <VisibilityBadge
                                                    isActive={product.isActive}
                                                />
                                            </div>
                                            {actionsFor(product)}
                                        </div>
                                    </li>
                                ))}
                            </ul>

                            {/* telas largas: tabela */}
                            <div className="overflow-x-auto max-xl:hidden">
                                <table className="w-full text-left text-sm whitespace-nowrap">
                                    <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                                        <tr>
                                            <th className="px-6 py-4">
                                                Produto
                                            </th>
                                            <th className="px-6 py-4">Preço</th>
                                            <th className="px-6 py-4">
                                                Disponibilidade
                                            </th>
                                            <th className="px-6 py-4">
                                                Status
                                            </th>
                                            <th className="px-6 py-4 text-right">
                                                Ações
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-app-border divide-y">
                                        {data.items.map((product) => (
                                            <tr
                                                key={product.id}
                                                className={`transition-colors hover:bg-zinc-50/50 ${product.isActive ? '' : 'bg-zinc-50/70'}`}
                                            >
                                                <td className="px-6 py-4">
                                                    <ProductSummary
                                                        product={product}
                                                    />
                                                </td>
                                                <td className="px-6 py-4">
                                                    <ProductPrice
                                                        product={product}
                                                    />
                                                </td>
                                                <td className="px-6 py-4">
                                                    {availabilityOf(product)}
                                                </td>
                                                <td className="px-6 py-4">
                                                    <VisibilityBadge
                                                        isActive={
                                                            product.isActive
                                                        }
                                                    />
                                                </td>
                                                <td className="px-6 py-4">
                                                    {actionsFor(product)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                    <Pagination
                        page={page}
                        totalPages={Math.ceil(data.total / PAGE_SIZE)}
                        onChange={goToPage}
                        className="border-app-border border-t py-4"
                    />
                </>
            )}
        </div>
    )
}

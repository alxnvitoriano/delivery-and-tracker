import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
    EditIcon,
    EyeIcon,
    EyeOffIcon,
    PackageXIcon,
    PlusIcon,
} from 'lucide-react'
import type { Product } from '../../types'
import Loading from '../../components/Loading'
import LoadError from '../../components/LoadError'
import Pagination from '../../components/Pagination'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import {
    listProducts,
    updateProduct,
    type ProductInput,
    type ProductQuery,
} from '../../services/products'
import { getCategoryName } from '../../utils/categories'
import { formatPrice } from '../../utils/pricing'

const PAGE_SIZE = 50

const actionClass =
    'rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors disabled:cursor-not-allowed disabled:opacity-40'

export default function AdminProducts() {
    const [searchParams, setSearchParams] = useSearchParams()
    const page = Math.min(
        10_000,
        Math.max(1, Math.floor(Number(searchParams.get('page'))) || 1)
    )

    // o admin vê também os ocultos, em ordem alfabética
    const query: ProductQuery = {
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

    const handleMarkOutOfStock = (product: Product) => {
        if (!window.confirm(`Marcar "${product.name}" como sem estoque?`))
            return
        void saveChange(
            product,
            { stock: 0 },
            `"${product.name}" marcado como sem estoque`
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

    const renderRows = (products: Product[]) =>
        products.map((product) => {
            const inStock = product.stock > 0
            const busy = busyId === product.id
            return (
                <tr
                    key={product.id}
                    className={`transition-colors hover:bg-zinc-50/50 ${product.isActive ? '' : 'bg-zinc-50/70'}`}
                >
                    <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                            <img
                                src={product.image}
                                alt=""
                                className={`bg-app-cream size-12 shrink-0 rounded-lg object-contain p-1 ${product.isActive ? '' : 'opacity-50'}`}
                            />
                            <div>
                                <p className="font-semibold text-zinc-900">
                                    {product.name}
                                </p>
                                <p className="text-xs text-zinc-500">
                                    {getCategoryName(product.category)}
                                </p>
                            </div>
                        </div>
                    </td>
                    <td className="px-6 py-4">
                        <p className="font-medium">
                            {formatPrice(product.price)}
                        </p>
                        {product.originalPrice !== null && (
                            <p className="text-xs text-zinc-400 line-through">
                                {formatPrice(product.originalPrice)}
                            </p>
                        )}
                    </td>
                    <td className="px-6 py-4">
                        <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${inStock ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}
                        >
                            {inStock
                                ? `${product.stock} em estoque`
                                : 'Sem estoque'}
                        </span>
                    </td>
                    <td className="px-6 py-4">
                        <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${product.isActive ? 'bg-green-100 text-green-700' : 'bg-zinc-200 text-zinc-600'}`}
                        >
                            {product.isActive ? 'Na loja' : 'Oculto'}
                        </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                            <Link
                                to={`/admin/products/${product.id}/edit`}
                                aria-label={`Editar ${product.name}`}
                                title="Editar"
                                className="hover:text-app-orange rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-orange-50"
                            >
                                <EditIcon className="size-4" />
                            </Link>
                            <button
                                type="button"
                                onClick={() => handleToggleVisibility(product)}
                                disabled={busy}
                                aria-label={
                                    product.isActive
                                        ? `Ocultar ${product.name} da loja`
                                        : `Mostrar ${product.name} na loja`
                                }
                                title={
                                    product.isActive
                                        ? 'Ocultar da loja'
                                        : 'Mostrar na loja'
                                }
                                className={`${actionClass} hover:text-app-green hover:bg-green-50`}
                            >
                                {product.isActive ? (
                                    <EyeOffIcon className="size-4" />
                                ) : (
                                    <EyeIcon className="size-4" />
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={() => handleMarkOutOfStock(product)}
                                disabled={!inStock || busy}
                                aria-label={`Marcar ${product.name} como sem estoque`}
                                title="Marcar sem estoque"
                                className={`${actionClass} hover:bg-red-50 hover:text-red-600 disabled:hover:bg-zinc-100 disabled:hover:text-zinc-500`}
                            >
                                <PackageXIcon className="size-4" />
                            </button>
                        </div>
                    </td>
                </tr>
            )
        })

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
                    to="/admin/products/new"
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
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm whitespace-nowrap">
                            <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                                <tr>
                                    <th className="px-6 py-4">Produto</th>
                                    <th className="px-6 py-4">Preço</th>
                                    <th className="px-6 py-4">Estoque</th>
                                    <th className="px-6 py-4">Status</th>
                                    <th className="px-6 py-4 text-right">
                                        Ações
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-app-border divide-y">
                                {data.items.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={5}
                                            className="px-6 py-8 text-center text-zinc-500"
                                        >
                                            Nenhum produto cadastrado.
                                        </td>
                                    </tr>
                                ) : (
                                    renderRows(data.items)
                                )}
                            </tbody>
                        </table>
                    </div>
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

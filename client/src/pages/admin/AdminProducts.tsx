import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { EditIcon, PlusIcon, XIcon } from 'lucide-react'
import type { Product } from '../../types'
import Loading from '../../components/Loading'
import { categoriesData } from '../../assets/assets'
import {
    getProducts,
    useSimulatedLoading,
} from '../../components/Admin/adminData'
import { formatPrice } from '../../utils/pricing'

const CATEGORY_NAMES = new Map(categoriesData.map((c) => [c.slug, c.name]))

export default function AdminProducts() {
    const loading = useSimulatedLoading()
    const [products, setProducts] = useState<Product[]>(getProducts)

    const handleMarkOutOfStock = (product: Product) => {
        if (!window.confirm(`Marcar "${product.name}" como sem estoque?`))
            return
        setProducts((prev) =>
            prev.map((p) => (p._id === product._id ? { ...p, stock: 0 } : p))
        )
        toast.success(`"${product.name}" marcado como sem estoque`)
    }

    if (loading) return <Loading />

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="border-app-border flex flex-wrap items-center justify-between gap-4 border-b px-6 py-5">
                <div>
                    <h1 className="text-xl font-semibold text-zinc-900">
                        Produtos
                    </h1>
                    <p className="text-app-text-light text-sm">
                        {products.length} cadastrados
                    </p>
                </div>
                <Link
                    to="/admin/products/new"
                    className="bg-app-green flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-950"
                >
                    <PlusIcon className="size-4" /> Novo produto
                </Link>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                    <thead className="bg-app-cream/50 text-xs font-semibold text-zinc-500 uppercase">
                        <tr>
                            <th className="px-6 py-4">Produto</th>
                            <th className="px-6 py-4">Preço</th>
                            <th className="px-6 py-4">Estoque</th>
                            <th className="px-6 py-4 text-right">Ações</th>
                        </tr>
                    </thead>
                    <tbody className="divide-app-border divide-y">
                        {products.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={4}
                                    className="px-6 py-8 text-center text-zinc-500"
                                >
                                    Nenhum produto cadastrado.
                                </td>
                            </tr>
                        ) : (
                            products.map((product) => {
                                const inStock = product.stock > 0
                                return (
                                    <tr
                                        key={product._id}
                                        className="transition-colors hover:bg-zinc-50/50"
                                    >
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <img
                                                    src={product.image}
                                                    alt=""
                                                    className="bg-app-cream size-12 shrink-0 rounded-lg object-contain p-1"
                                                />
                                                <div>
                                                    <p className="font-semibold text-zinc-900">
                                                        {product.name}
                                                    </p>
                                                    <p className="text-xs text-zinc-500">
                                                        {CATEGORY_NAMES.get(
                                                            product.category
                                                        ) ?? 'Sem categoria'}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 font-medium">
                                            {formatPrice(product.price)}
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
                                        <td className="px-6 py-4 text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <Link
                                                    to={`/admin/products/${product._id}/edit`}
                                                    aria-label={`Editar ${product.name}`}
                                                    title="Editar"
                                                    className="hover:text-app-orange rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-orange-50"
                                                >
                                                    <EditIcon className="size-4" />
                                                </Link>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleMarkOutOfStock(
                                                            product
                                                        )
                                                    }
                                                    disabled={!inStock}
                                                    aria-label={`Marcar ${product.name} como sem estoque`}
                                                    title="Marcar sem estoque"
                                                    className="rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-zinc-100 disabled:hover:text-zinc-500"
                                                >
                                                    <XIcon className="size-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

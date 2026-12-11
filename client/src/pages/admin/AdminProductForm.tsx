import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeftIcon } from 'lucide-react'
import type { Product } from '../../types'
import Loading from '../../components/Loading'
import { categoriesData } from '../../assets/assets'
import {
    getProducts,
    useSimulatedLoading,
} from '../../components/Admin/adminData'

// campos numéricos ficam como texto enquanto o usuário digita
interface ProductFormData {
    name: string
    description: string
    price: string
    originalPrice: string
    image: string
    category: string
    unit: string
    stock: string
    isOrganic: boolean
}

const EMPTY_FORM: ProductFormData = {
    name: '',
    description: '',
    price: '',
    originalPrice: '',
    image: '',
    category: '',
    unit: '',
    stock: '',
    isOrganic: false,
}

const toFormData = (product: Product): ProductFormData => ({
    name: product.name,
    description: product.description,
    price: String(product.price),
    originalPrice:
        product.originalPrice > product.price
            ? String(product.originalPrice)
            : '',
    image: product.image,
    category: product.category,
    unit: product.unit,
    stock: String(product.stock),
    isOrganic: product.isOrganic,
})

const inputClass =
    'w-full rounded-lg border border-zinc-200 px-4 py-2.5 outline-none transition-all focus:border-app-green focus:ring-1 focus:ring-app-green'
const labelClass = 'mb-2 block text-sm font-medium text-zinc-700'

// "novo" e "editar" usam o mesmo componente: a key recria o formulário ao trocar entre eles
export default function AdminProductForm() {
    const { id } = useParams()
    return (
        <ProductForm
            key={id ?? 'new'}
            id={id}
        />
    )
}

function ProductForm({ id }: { id?: string }) {
    const navigate = useNavigate()
    const isEdit = Boolean(id)
    const product = id ? getProducts().find((p) => p._id === id) : undefined
    const loading = useSimulatedLoading(isEdit)

    const [formData, setFormData] = useState<ProductFormData>(() =>
        product ? toFormData(product) : EMPTY_FORM
    )
    const [imageFile, setImageFile] = useState<File | null>(null)
    const [saving, setSaving] = useState(false)

    const filePreview = useMemo(
        () => (imageFile ? URL.createObjectURL(imageFile) : null),
        [imageFile]
    )
    useEffect(
        () => () => {
            if (filePreview) URL.revokeObjectURL(filePreview)
        },
        [filePreview]
    )
    const imagePreview = filePreview ?? formData.image

    // sem API ainda: simula o envio e volta para a lista
    useEffect(() => {
        if (!saving) return
        const timer = setTimeout(() => {
            toast.success(
                isEdit ? 'Produto atualizado!' : 'Produto cadastrado!'
            )
            navigate('/admin/products')
        }, 800)
        return () => clearTimeout(timer)
    }, [saving, isEdit, navigate])

    const update = <K extends keyof ProductFormData>(
        field: K,
        value: ProductFormData[K]
    ) => setFormData((prev) => ({ ...prev, [field]: value }))

    const handleSubmit = (e: React.SubmitEvent) => {
        e.preventDefault()
        if (
            formData.originalPrice &&
            Number(formData.originalPrice) <= Number(formData.price)
        ) {
            toast.error('O preço original deve ser maior que o preço de venda.')
            return
        }
        setSaving(true)
    }

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="border-app-border flex items-center gap-4 border-b px-6 py-5">
                <Link
                    to="/admin/products"
                    aria-label="Voltar para produtos"
                    className="rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-zinc-200"
                >
                    <ArrowLeftIcon className="size-5" />
                </Link>
                <h1 className="text-xl font-semibold text-zinc-900">
                    {isEdit ? 'Editar produto' : 'Novo produto'}
                </h1>
            </div>

            {loading ? (
                <Loading />
            ) : isEdit && !product ? (
                <div className="px-6 py-16 text-center">
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        Produto não encontrado
                    </p>
                    <p className="mb-5 text-sm text-zinc-500">
                        Ele pode ter sido removido ou o link está incorreto.
                    </p>
                    <Link
                        to="/admin/products"
                        className="bg-app-green hover:bg-app-green-light inline-block rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
                    >
                        Voltar para produtos
                    </Link>
                </div>
            ) : (
                <form
                    onSubmit={handleSubmit}
                    className="space-y-6 p-6"
                >
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                        <div>
                            <label
                                htmlFor="product-name"
                                className={labelClass}
                            >
                                Nome
                            </label>
                            <input
                                id="product-name"
                                required
                                type="text"
                                value={formData.name}
                                onChange={(e) => update('name', e.target.value)}
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="product-category"
                                className={labelClass}
                            >
                                Categoria
                            </label>
                            <select
                                id="product-category"
                                required
                                value={formData.category}
                                onChange={(e) =>
                                    update('category', e.target.value)
                                }
                                className={`${inputClass} bg-white`}
                            >
                                <option value="">
                                    Selecione uma categoria
                                </option>
                                {categoriesData.map((c) => (
                                    <option
                                        key={c.slug}
                                        value={c.slug}
                                    >
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label
                                htmlFor="product-price"
                                className={labelClass}
                            >
                                Preço (R$)
                            </label>
                            <input
                                id="product-price"
                                required
                                type="number"
                                step="0.01"
                                min="0.01"
                                inputMode="decimal"
                                value={formData.price}
                                onChange={(e) =>
                                    update('price', e.target.value)
                                }
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="product-original-price"
                                className={labelClass}
                            >
                                Preço original (R$){' '}
                                <span className="font-normal text-zinc-400">
                                    — opcional, mostra o desconto
                                </span>
                            </label>
                            <input
                                id="product-original-price"
                                type="number"
                                step="0.01"
                                min="0"
                                inputMode="decimal"
                                value={formData.originalPrice}
                                onChange={(e) =>
                                    update('originalPrice', e.target.value)
                                }
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="product-unit"
                                className={labelClass}
                            >
                                Unidade
                            </label>
                            <input
                                id="product-unit"
                                required
                                type="text"
                                placeholder="Ex.: kg, 500g, unidade"
                                value={formData.unit}
                                onChange={(e) => update('unit', e.target.value)}
                                className={inputClass}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="product-stock"
                                className={labelClass}
                            >
                                Estoque
                            </label>
                            <input
                                id="product-stock"
                                required
                                type="number"
                                min="0"
                                step="1"
                                inputMode="numeric"
                                value={formData.stock}
                                onChange={(e) =>
                                    update('stock', e.target.value)
                                }
                                className={inputClass}
                            />
                        </div>
                        <div className="md:col-span-2">
                            <label
                                htmlFor="product-image"
                                className={labelClass}
                            >
                                Imagem do produto
                            </label>
                            <div className="flex items-center gap-4">
                                {imagePreview && (
                                    <div className="bg-app-cream size-16 shrink-0 overflow-hidden rounded-lg border border-zinc-200">
                                        <img
                                            src={imagePreview}
                                            alt="Pré-visualização"
                                            className="h-full w-full object-contain p-1"
                                        />
                                    </div>
                                )}
                                <input
                                    id="product-image"
                                    type="file"
                                    accept="image/*"
                                    required={!formData.image}
                                    onChange={(e) =>
                                        setImageFile(
                                            e.target.files?.[0] ?? null
                                        )
                                    }
                                    className="file:bg-app-orange focus:border-app-green w-full cursor-pointer rounded-lg border border-zinc-200 px-4 py-2.5 transition-all outline-none file:mr-4 file:rounded-lg file:border-0 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-orange-600"
                                />
                            </div>
                        </div>
                        <div className="md:col-span-2">
                            <label
                                htmlFor="product-description"
                                className={labelClass}
                            >
                                Descrição
                            </label>
                            <textarea
                                id="product-description"
                                required
                                rows={4}
                                value={formData.description}
                                onChange={(e) =>
                                    update('description', e.target.value)
                                }
                                className={`${inputClass} resize-none`}
                            />
                        </div>
                        <div className="flex items-center gap-3">
                            <input
                                type="checkbox"
                                id="product-organic"
                                checked={formData.isOrganic}
                                onChange={(e) =>
                                    update('isOrganic', e.target.checked)
                                }
                                className="text-app-green focus:ring-app-green size-5 cursor-pointer rounded border-zinc-300"
                            />
                            <label
                                htmlFor="product-organic"
                                className="cursor-pointer text-sm font-medium text-zinc-700"
                            >
                                Produto orgânico
                            </label>
                        </div>
                    </div>

                    <div className="border-app-border flex justify-end gap-3 border-t pt-6">
                        <Link
                            to="/admin/products"
                            className="rounded-lg bg-zinc-100 px-6 py-2.5 font-medium text-zinc-600 transition-colors hover:bg-zinc-200"
                        >
                            Cancelar
                        </Link>
                        <button
                            disabled={saving}
                            type="submit"
                            className="bg-app-orange rounded-lg px-6 py-2.5 font-medium text-white transition-colors hover:bg-orange-600 disabled:opacity-50"
                        >
                            {saving ? 'Salvando...' : 'Salvar produto'}
                        </button>
                    </div>
                </form>
            )}
        </div>
    )
}

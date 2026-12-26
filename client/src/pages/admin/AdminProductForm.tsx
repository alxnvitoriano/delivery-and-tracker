import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeftIcon } from 'lucide-react'
import type { Product } from '../../types'
import Loading from '../../components/Loading'
import LoadError from '../../components/LoadError'
import PhotoField from '../../components/Admin/PhotoField'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { ApiError, errorMessage } from '../../services/api'
import { uploadImage } from '../../services/images'
import { listOptionGroups } from '../../services/optionGroups'
import {
    createProduct,
    getProduct,
    updateProduct,
    type ProductInput,
} from '../../services/products'
import type { PickedPhoto } from '../../utils/photo'
import { choiceRule } from '../../utils/productOptions'

// campos numéricos ficam como texto enquanto o usuário digita
interface ProductFormData {
    name: string
    description: string
    price: string
    originalPrice: string
    image: string
    unit: string
    isOrganic: boolean
    isAvailable: boolean
    isActive: boolean
}

// erros da API por campo (details), com os mesmos nomes do corpo enviado
type FieldErrors = Partial<
    Record<keyof ProductFormData | 'optionGroupIds', string>
>

const EMPTY_FORM: ProductFormData = {
    name: '',
    description: '',
    price: '',
    originalPrice: '',
    image: '',
    unit: '',
    isOrganic: false,
    isAvailable: true,
    isActive: true,
}

const ORIGINAL_PRICE_MESSAGE =
    'O preço original deve ser maior que o preço de venda.'
const MISSING_IMAGE_MESSAGE = 'Escolha a foto do produto.'

const toFormData = (product: Product): ProductFormData => ({
    name: product.name,
    description: product.description,
    price: String(product.price),
    originalPrice:
        product.originalPrice === null ? '' : String(product.originalPrice),
    image: product.image,
    unit: product.unit,
    isOrganic: product.isOrganic,
    isAvailable: product.isAvailable,
    isActive: product.isActive,
})

// Os inputs type="number" só deixam enviar números válidos; o preço original
// vazio vira null, o que tira o produto da promoção.
const toInput = (form: ProductFormData): ProductInput => ({
    name: form.name.trim(),
    description: form.description.trim(),
    price: Number(form.price),
    originalPrice: form.originalPrice.trim()
        ? Number(form.originalPrice)
        : null,
    image: form.image.trim(),
    unit: form.unit.trim(),
    isOrganic: form.isOrganic,
    isAvailable: form.isAvailable,
    isActive: form.isActive,
})

const inputClass =
    'w-full rounded-lg border border-zinc-200 px-4 py-2.5 outline-none transition-all focus:border-app-green focus:ring-1 focus:ring-app-green aria-invalid:border-red-400'
const labelClass = 'mb-2 block text-sm font-medium text-zinc-700'

const FieldError = ({ id, message }: { id: string; message?: string }) =>
    message ? (
        <p
            id={id}
            className="mt-1.5 text-xs text-red-600"
        >
            {message}
        </p>
    ) : null

// "novo" e "editar" usam o mesmo componente; ao editar, o produto vem da API
export default function AdminProductForm() {
    const { base } = usePanelStore()
    const { id } = useParams()
    const isEdit = id !== undefined
    const {
        data: product,
        error,
        loading,
        reload,
    } = useRemoteData(isEdit ? `product:${id}` : null, (signal) =>
        getProduct(id ?? '', signal)
    )

    const renderBody = () => {
        if (loading) return <Loading />
        if (error instanceof ApiError && error.status === 404) {
            return (
                <div className="px-6 py-16 text-center">
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        Produto não encontrado
                    </p>
                    <p className="mb-5 text-sm text-zinc-500">
                        O link pode estar incorreto.
                    </p>
                    <Link
                        to={`${base}/products`}
                        className="bg-app-green hover:bg-app-green-light inline-block rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
                    >
                        Voltar para produtos
                    </Link>
                </div>
            )
        }
        if (error !== undefined) {
            return (
                <LoadError
                    title="Não foi possível carregar o produto"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            )
        }
        // a key recria o formulário ao trocar entre "novo" e "editar"
        return (
            <ProductForm
                key={product?.id ?? 'new'}
                product={product}
            />
        )
    }

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="border-app-border flex items-center gap-4 border-b px-6 py-5">
                <Link
                    to={`${base}/products`}
                    aria-label="Voltar para produtos"
                    className="rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-zinc-200"
                >
                    <ArrowLeftIcon className="size-5" />
                </Link>
                <h1 className="text-xl font-semibold text-zinc-900">
                    {isEdit ? 'Editar produto' : 'Novo produto'}
                </h1>
            </div>
            {renderBody()}
        </div>
    )
}

function ProductForm({ product }: { product?: Product }) {
    const navigate = useNavigate()
    const { base, storeId } = usePanelStore()
    const [formData, setFormData] = useState<ProductFormData>(() =>
        product ? toFormData(product) : EMPTY_FORM
    )
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
    const [saving, setSaving] = useState(false)
    // foto escolhida no aparelho: só vai para a API ao salvar
    const [photo, setPhoto] = useState<PickedPhoto | null>(null)
    const [preparingPhoto, setPreparingPhoto] = useState(false)
    // null enquanto a loja não mexe: aí o produto fica com os que já tem
    const [optionGroupIds, setOptionGroupIds] = useState<string[] | null>(null)

    const update = <K extends keyof ProductFormData>(
        field: K,
        value: ProductFormData[K]
    ) => {
        setFormData((prev) => ({ ...prev, [field]: value }))
        setFieldErrors((prev) => ({ ...prev, [field]: undefined }))
    }

    // liga o campo à sua mensagem de erro, para leitores de tela
    const errorProps = (field: keyof ProductFormData) => ({
        'aria-invalid': Boolean(fieldErrors[field]),
        'aria-describedby': fieldErrors[field] ? `${field}-error` : undefined,
    })

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        const input: ProductInput = {
            ...toInput(formData),
            ...(optionGroupIds ? { optionGroupIds } : {}),
        }
        if (
            input.originalPrice !== null &&
            input.originalPrice <= input.price
        ) {
            setFieldErrors({ originalPrice: ORIGINAL_PRICE_MESSAGE })
            toast.error(ORIGINAL_PRICE_MESSAGE)
            return
        }
        if (!photo && input.image === '') {
            setFieldErrors({ image: MISSING_IMAGE_MESSAGE })
            toast.error(MISSING_IMAGE_MESSAGE)
            return
        }

        setSaving(true)
        try {
            if (photo) {
                input.image = await uploadImage(
                    photo.blob,
                    product?.storeId ?? storeId
                )
                // se salvar falhar, a próxima tentativa não envia a foto de novo
                update('image', input.image)
                setPhoto(null)
            }
            if (product) await updateProduct(product.id, input)
            else await createProduct(input, storeId)
            toast.success(
                product ? 'Produto atualizado!' : 'Produto cadastrado!'
            )
            navigate(`${base}/products`)
        } catch (error) {
            setFieldErrors(
                error instanceof ApiError ? (error.details ?? {}) : {}
            )
            toast.error(errorMessage(error))
            setSaving(false)
        }
    }

    return (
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
                        minLength={2}
                        maxLength={120}
                        value={formData.name}
                        onChange={(e) => update('name', e.target.value)}
                        className={inputClass}
                        {...errorProps('name')}
                    />
                    <FieldError
                        id="name-error"
                        message={fieldErrors.name}
                    />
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
                        max="100000"
                        inputMode="decimal"
                        value={formData.price}
                        onChange={(e) => update('price', e.target.value)}
                        className={inputClass}
                        {...errorProps('price')}
                    />
                    <FieldError
                        id="price-error"
                        message={fieldErrors.price}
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
                        min="0.01"
                        max="100000"
                        inputMode="decimal"
                        value={formData.originalPrice}
                        onChange={(e) =>
                            update('originalPrice', e.target.value)
                        }
                        className={inputClass}
                        {...errorProps('originalPrice')}
                    />
                    <FieldError
                        id="originalPrice-error"
                        message={fieldErrors.originalPrice}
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
                        maxLength={20}
                        placeholder="Ex.: kg, 500g, un"
                        value={formData.unit}
                        onChange={(e) => update('unit', e.target.value)}
                        className={inputClass}
                        {...errorProps('unit')}
                    />
                    <FieldError
                        id="unit-error"
                        message={fieldErrors.unit}
                    />
                </div>
                <div className="md:col-span-2">
                    <PhotoField
                        label="Foto do produto"
                        linkLabel="URL da imagem"
                        hint="A foto aparece quadrada na vitrine: deixe o produto no centro."
                        error={fieldErrors.image}
                        url={formData.image}
                        onUrlChange={(url) => update('image', url)}
                        photo={photo}
                        preparing={preparingPhoto}
                        onPreparingChange={setPreparingPhoto}
                        onPhotoChange={(picked) => {
                            setPhoto(picked)
                            setFieldErrors((prev) => ({
                                ...prev,
                                image: undefined,
                            }))
                        }}
                    />
                </div>
                <div className="md:col-span-2">
                    <label
                        htmlFor="product-description"
                        className={labelClass}
                    >
                        Descrição{' '}
                        <span className="font-normal text-zinc-400">
                            — opcional
                        </span>
                    </label>
                    <textarea
                        id="product-description"
                        rows={4}
                        maxLength={1000}
                        value={formData.description}
                        onChange={(e) => update('description', e.target.value)}
                        className={`${inputClass} resize-none`}
                        {...errorProps('description')}
                    />
                    <FieldError
                        id="description-error"
                        message={fieldErrors.description}
                    />
                </div>
                <OptionGroupsField
                    storeId={product?.storeId ?? storeId}
                    selected={
                        optionGroupIds ??
                        product?.optionGroups.map((group) => group.id) ??
                        []
                    }
                    error={fieldErrors.optionGroupIds}
                    onChange={(ids) => {
                        setOptionGroupIds(ids)
                        setFieldErrors((prev) => ({
                            ...prev,
                            optionGroupIds: undefined,
                        }))
                    }}
                />
                <div className="flex items-center gap-3">
                    <input
                        type="checkbox"
                        id="product-organic"
                        checked={formData.isOrganic}
                        onChange={(e) => update('isOrganic', e.target.checked)}
                        className="text-app-green focus:ring-app-green size-5 cursor-pointer rounded border-zinc-300"
                    />
                    <label
                        htmlFor="product-organic"
                        className="cursor-pointer text-sm font-medium text-zinc-700"
                    >
                        Produto orgânico
                    </label>
                </div>
                <div className="flex items-center gap-3">
                    <input
                        type="checkbox"
                        id="product-available"
                        checked={formData.isAvailable}
                        onChange={(e) =>
                            update('isAvailable', e.target.checked)
                        }
                        className="text-app-green focus:ring-app-green size-5 cursor-pointer rounded border-zinc-300"
                    />
                    <label
                        htmlFor="product-available"
                        className="cursor-pointer text-sm font-medium text-zinc-700"
                    >
                        Disponível para pedidos
                    </label>
                </div>
                <div className="flex items-center gap-3">
                    <input
                        type="checkbox"
                        id="product-active"
                        checked={formData.isActive}
                        onChange={(e) => update('isActive', e.target.checked)}
                        className="text-app-green focus:ring-app-green size-5 cursor-pointer rounded border-zinc-300"
                    />
                    <label
                        htmlFor="product-active"
                        className="cursor-pointer text-sm font-medium text-zinc-700"
                    >
                        Visível na loja
                    </label>
                </div>
            </div>

            <div className="border-app-border flex justify-end gap-3 border-t pt-6">
                <Link
                    to={`${base}/products`}
                    className="rounded-lg bg-zinc-100 px-6 py-2.5 font-medium text-zinc-600 transition-colors hover:bg-zinc-200"
                >
                    Cancelar
                </Link>
                <button
                    disabled={saving || preparingPhoto}
                    type="submit"
                    className="bg-app-orange rounded-lg px-6 py-2.5 font-medium text-white transition-colors hover:bg-orange-600 disabled:opacity-50"
                >
                    {saving ? 'Salvando...' : 'Salvar produto'}
                </button>
            </div>
        </form>
    )
}

interface OptionGroupsFieldProps {
    storeId: string
    selected: string[]
    error?: string
    onChange: (ids: string[]) => void
}

// Quais grupos de adicionais da loja o cliente escolhe neste produto. Se a lista
// não carregar, o resto do formulário continua funcionando.
function OptionGroupsField({
    storeId,
    selected,
    error: fieldError,
    onChange,
}: OptionGroupsFieldProps) {
    const { base } = usePanelStore()
    const {
        data: groups,
        error,
        reload,
    } = useRemoteData(`option-groups:${storeId}`, (signal) =>
        listOptionGroups(storeId, signal)
    )

    const toggle = (id: string) =>
        onChange(
            selected.includes(id)
                ? selected.filter((other) => other !== id)
                : [...selected, id]
        )

    return (
        <fieldset className="md:col-span-2">
            <legend className={labelClass}>
                Adicionais{' '}
                <span className="font-normal text-zinc-400">
                    — o que o cliente escolhe neste produto
                </span>
            </legend>
            {error !== undefined ? (
                <p className="text-sm text-zinc-500">
                    Não foi possível carregar os adicionais.{' '}
                    <button
                        type="button"
                        onClick={reload}
                        className="text-app-green font-medium underline"
                    >
                        Tentar novamente
                    </button>
                </p>
            ) : !groups ? (
                <p className="text-sm text-zinc-500">Carregando...</p>
            ) : groups.length === 0 ? (
                <p className="text-sm text-zinc-500">
                    A loja ainda não tem grupos de adicionais. Eles são criados
                    em{' '}
                    <Link
                        to={`${base}/options`}
                        className="text-app-green font-medium underline"
                    >
                        Adicionais
                    </Link>
                    .
                </p>
            ) : (
                <ul className="border-app-border divide-app-border divide-y rounded-xl border px-4">
                    {groups.map((group) => (
                        <li key={group.id}>
                            <label className="flex cursor-pointer items-center gap-3 py-3 text-sm">
                                <input
                                    type="checkbox"
                                    checked={selected.includes(group.id)}
                                    onChange={() => toggle(group.id)}
                                    className="text-app-green focus:ring-app-green size-5 shrink-0 cursor-pointer rounded border-zinc-300"
                                />
                                <span className="min-w-0 break-words">
                                    <span className="font-medium text-zinc-700">
                                        {group.name}
                                    </span>{' '}
                                    <span className="text-xs text-zinc-500">
                                        {choiceRule(group)}
                                    </span>
                                </span>
                            </label>
                        </li>
                    ))}
                </ul>
            )}
            <FieldError
                id="optionGroupIds-error"
                message={fieldError}
            />
        </fieldset>
    )
}

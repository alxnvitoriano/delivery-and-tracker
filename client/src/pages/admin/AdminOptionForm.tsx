import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowLeftIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import type { PanelOptionGroup, Product } from '../../types'
import Loading from '../../components/Loading'
import LoadError from '../../components/LoadError'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { ApiError, errorMessage } from '../../services/api'
import {
    createOptionGroup,
    listOptionGroups,
    updateOptionGroup,
    type OptionGroupInput,
} from '../../services/optionGroups'
import { listStoreProducts } from '../../services/products'
import { choiceRule } from '../../utils/productOptions'

// mesmo limite da API
const MAX_OPTIONS = 40

// uma linha do formulário; os números ficam como texto enquanto a loja digita
interface OptionRow {
    // só desta tela: a linha nova ainda não tem id
    key: number
    id?: string
    name: string
    price: string
    isAvailable: boolean
}

interface GroupFormData {
    name: string
    minChoices: string
    maxChoices: string
    options: OptionRow[]
    productIds: string[]
}

const emptyRow = (key: number): OptionRow => ({
    key,
    name: '',
    price: '',
    isAvailable: true,
})

const toFormData = (group?: PanelOptionGroup): GroupFormData =>
    group
        ? {
              name: group.name,
              minChoices: String(group.minChoices),
              maxChoices: String(group.maxChoices),
              options: group.options.map((option, key) => ({
                  ...option,
                  key,
                  price: option.price === 0 ? '' : String(option.price),
              })),
              productIds: group.productIds,
          }
        : {
              name: '',
              minChoices: '0',
              maxChoices: '1',
              options: [emptyRow(0)],
              productIds: [],
          }

const toInput = (form: GroupFormData): OptionGroupInput => ({
    name: form.name.trim(),
    minChoices: Number(form.minChoices),
    maxChoices: Number(form.maxChoices),
    // preço vazio: a opção não muda o valor do produto
    options: form.options.map(({ id, name, price, isAvailable }) => ({
        ...(id === undefined ? {} : { id }),
        name: name.trim(),
        price: Number(price),
        isAvailable,
    })),
    productIds: form.productIds,
})

const inputClass =
    'w-full rounded-lg border border-zinc-200 px-4 py-2.5 outline-none transition-all focus:border-app-green focus:ring-1 focus:ring-app-green aria-invalid:border-red-400'
const labelClass = 'mb-2 block text-sm font-medium text-zinc-700'
const checkboxClass =
    'text-app-green focus:ring-app-green size-5 shrink-0 cursor-pointer rounded border-zinc-300'
const rowButtonClass =
    'rounded-lg bg-zinc-100 p-2.5 text-zinc-500 transition-colors disabled:cursor-not-allowed disabled:opacity-40'

const FieldError = ({ id, message }: { id: string; message?: string }) =>
    message ? (
        <p
            id={id}
            className="mt-1.5 text-xs text-red-600"
        >
            {message}
        </p>
    ) : null

// "novo" e "editar" usam o mesmo formulário
export default function AdminOptionForm() {
    const { base, storeId } = usePanelStore()
    const { id } = useParams()
    const { data, error, reload } = useRemoteData(
        `option-form:${storeId}:${id ?? 'new'}`,
        async (signal) => {
            const [groups, products] = await Promise.all([
                id === undefined ? [] : listOptionGroups(storeId, signal),
                listStoreProducts(storeId, signal),
            ])
            return { group: groups.find((group) => group.id === id), products }
        }
    )

    const renderBody = () => {
        if (error !== undefined) {
            return (
                <LoadError
                    title="Não foi possível carregar os adicionais"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            )
        }
        if (!data) return <Loading />
        if (id !== undefined && !data.group) {
            return (
                <div className="px-6 py-16 text-center">
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        Grupo não encontrado
                    </p>
                    <p className="mb-5 text-sm text-zinc-500">
                        Ele pode ter sido excluído ou ser de outra loja.
                    </p>
                    <Link
                        to={`${base}/options`}
                        className="bg-app-green hover:bg-app-green-light inline-block rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
                    >
                        Voltar para adicionais
                    </Link>
                </div>
            )
        }
        // a key recria o formulário ao trocar de grupo ou de loja
        return (
            <OptionGroupForm
                key={`${storeId}:${id ?? 'new'}`}
                group={data.group}
                products={data.products}
            />
        )
    }

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="border-app-border flex items-center gap-4 border-b px-6 py-5">
                <Link
                    to={`${base}/options`}
                    aria-label="Voltar para adicionais"
                    className="rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-zinc-200"
                >
                    <ArrowLeftIcon className="size-5" />
                </Link>
                <h1 className="text-xl font-semibold text-zinc-900">
                    {id === undefined
                        ? 'Novo grupo de adicionais'
                        : 'Editar grupo de adicionais'}
                </h1>
            </div>
            {renderBody()}
        </div>
    )
}

interface OptionGroupFormProps {
    group?: PanelOptionGroup
    // todos os da loja, também os ocultos
    products: Product[]
}

function OptionGroupForm({ group, products }: OptionGroupFormProps) {
    const navigate = useNavigate()
    const { base, storeId } = usePanelStore()
    const [form, setForm] = useState<GroupFormData>(() => toFormData(group))
    const nextKey = useRef(form.options.length)
    // erros da API por campo: "name", "maxChoices", "options.0.price"
    const [errors, setErrors] = useState<Record<string, string>>({})
    const [saving, setSaving] = useState(false)

    // os erros das opções vão pela posição: qualquer mudança limpa todos
    const change = (changes: Partial<GroupFormData>) => {
        setForm((prev) => ({ ...prev, ...changes }))
        setErrors({})
    }

    const changeOption = (key: number, changes: Partial<OptionRow>) =>
        change({
            options: form.options.map((row) =>
                row.key === key ? { ...row, ...changes } : row
            ),
        })

    const addOption = () => {
        change({ options: [...form.options, emptyRow(nextKey.current)] })
        nextKey.current += 1
    }

    const moveUp = (index: number) => {
        const options = [...form.options]
        const [row] = options.splice(index, 1)
        options.splice(index - 1, 0, row)
        change({ options })
    }

    const toggleProduct = (productId: string) =>
        change({
            productIds: form.productIds.includes(productId)
                ? form.productIds.filter((id) => id !== productId)
                : [...form.productIds, productId],
        })

    const allChecked = products.every((product) =>
        form.productIds.includes(product.id)
    )

    // liga o campo à sua mensagem de erro, para leitores de tela
    const errorProps = (field: string) => ({
        'aria-invalid': Boolean(errors[field]),
        'aria-describedby': errors[field] ? `${field}-error` : undefined,
    })

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        setSaving(true)
        try {
            const input = toInput(form)
            if (group) await updateOptionGroup(group.id, input)
            else await createOptionGroup(input, storeId)
            toast.success(group ? 'Grupo atualizado!' : 'Grupo criado!')
            navigate(`${base}/options`)
        } catch (error) {
            setErrors(error instanceof ApiError ? (error.details ?? {}) : {})
            toast.error(errorMessage(error))
            setSaving(false)
        }
    }

    const minChoices = Number(form.minChoices)
    const maxChoices = Number(form.maxChoices)

    return (
        <form
            onSubmit={handleSubmit}
            className="space-y-8 p-6"
        >
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div className="sm:col-span-2">
                    <label
                        htmlFor="group-name"
                        className={labelClass}
                    >
                        Nome do grupo
                    </label>
                    <input
                        id="group-name"
                        required
                        type="text"
                        minLength={2}
                        maxLength={60}
                        placeholder="Ex.: Tamanho, Complementos, Molhos"
                        value={form.name}
                        onChange={(e) => change({ name: e.target.value })}
                        className={inputClass}
                        {...errorProps('name')}
                    />
                    <FieldError
                        id="name-error"
                        message={errors.name}
                    />
                </div>
                <div>
                    <label
                        htmlFor="group-min"
                        className={labelClass}
                    >
                        Mínimo de escolhas{' '}
                        <span className="font-normal text-zinc-400">
                            — 0 deixa opcional
                        </span>
                    </label>
                    <input
                        id="group-min"
                        required
                        type="number"
                        min={0}
                        max={MAX_OPTIONS}
                        inputMode="numeric"
                        value={form.minChoices}
                        onChange={(e) => change({ minChoices: e.target.value })}
                        className={inputClass}
                        {...errorProps('minChoices')}
                    />
                    <FieldError
                        id="minChoices-error"
                        message={errors.minChoices}
                    />
                </div>
                <div>
                    <label
                        htmlFor="group-max"
                        className={labelClass}
                    >
                        Máximo de escolhas
                    </label>
                    <input
                        id="group-max"
                        required
                        type="number"
                        min={1}
                        max={MAX_OPTIONS}
                        inputMode="numeric"
                        value={form.maxChoices}
                        onChange={(e) => change({ maxChoices: e.target.value })}
                        className={inputClass}
                        {...errorProps('maxChoices')}
                    />
                    <FieldError
                        id="maxChoices-error"
                        message={errors.maxChoices}
                    />
                </div>
                {maxChoices >= 1 && minChoices <= maxChoices && (
                    <p className="text-sm text-zinc-500 sm:col-span-2">
                        O cliente vê:{' '}
                        <strong className="font-medium text-zinc-700">
                            {choiceRule({ minChoices, maxChoices })}
                        </strong>
                    </p>
                )}
            </div>

            <fieldset>
                <legend className="mb-1 text-sm font-medium text-zinc-700">
                    Opções
                </legend>
                <p className="mb-3 text-xs text-zinc-500">
                    O preço é somado ao do produto. Deixe vazio quando a opção
                    não muda o valor.
                </p>
                <ul className="space-y-3">
                    {form.options.map((row, index) => {
                        const label = row.name.trim() || `opção ${index + 1}`
                        const nameField = `options.${index}.name`
                        const priceField = `options.${index}.price`
                        return (
                            <li
                                key={row.key}
                                className="border-app-border rounded-xl border p-3"
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <input
                                        required
                                        type="text"
                                        maxLength={60}
                                        aria-label={`Nome da opção ${index + 1}`}
                                        placeholder="Ex.: Granola"
                                        value={row.name}
                                        onChange={(e) =>
                                            changeOption(row.key, {
                                                name: e.target.value,
                                            })
                                        }
                                        className={`${inputClass} min-w-40 flex-1 basis-48`}
                                        {...errorProps(nameField)}
                                    />
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        max="1000"
                                        inputMode="decimal"
                                        aria-label={`Preço da opção ${index + 1} (R$)`}
                                        placeholder="+ R$ 0,00"
                                        value={row.price}
                                        onChange={(e) =>
                                            changeOption(row.key, {
                                                price: e.target.value,
                                            })
                                        }
                                        className={`${inputClass} max-w-32`}
                                        {...errorProps(priceField)}
                                    />
                                    <div className="ml-auto flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => moveUp(index)}
                                            disabled={index === 0}
                                            aria-label={`Subir ${label}`}
                                            title="Subir"
                                            className={`${rowButtonClass} hover:bg-zinc-200`}
                                        >
                                            <ArrowUpIcon className="size-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                change({
                                                    options:
                                                        form.options.filter(
                                                            (other) =>
                                                                other.key !==
                                                                row.key
                                                        ),
                                                })
                                            }
                                            disabled={form.options.length === 1}
                                            aria-label={`Remover ${label}`}
                                            title="Remover"
                                            className={`${rowButtonClass} hover:bg-red-50 hover:text-red-600`}
                                        >
                                            <Trash2Icon className="size-4" />
                                        </button>
                                    </div>
                                </div>
                                <FieldError
                                    id={`${nameField}-error`}
                                    message={errors[nameField]}
                                />
                                <FieldError
                                    id={`${priceField}-error`}
                                    message={errors[priceField]}
                                />
                                <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-zinc-600">
                                    <input
                                        type="checkbox"
                                        checked={row.isAvailable}
                                        onChange={(e) =>
                                            changeOption(row.key, {
                                                isAvailable: e.target.checked,
                                            })
                                        }
                                        className={checkboxClass}
                                    />
                                    Disponível
                                </label>
                            </li>
                        )
                    })}
                </ul>
                <FieldError
                    id="options-error"
                    message={errors.options}
                />
                <button
                    type="button"
                    onClick={addOption}
                    disabled={form.options.length >= MAX_OPTIONS}
                    className="text-app-green mt-3 flex items-center gap-2 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium transition-colors hover:bg-zinc-200 disabled:opacity-50"
                >
                    <PlusIcon className="size-4" /> Adicionar opção
                </button>
            </fieldset>

            <fieldset>
                <legend className="mb-1 text-sm font-medium text-zinc-700">
                    Produtos com este grupo
                </legend>
                {products.length === 0 ? (
                    <p className="text-sm text-zinc-500">
                        A loja ainda não tem produtos. Depois de cadastrar,
                        marque aqui ou no próprio produto.
                    </p>
                ) : (
                    <>
                        <button
                            type="button"
                            onClick={() =>
                                change({
                                    productIds: allChecked
                                        ? []
                                        : products.map((product) => product.id),
                                })
                            }
                            className="text-app-green mb-2 text-xs font-semibold underline"
                        >
                            {allChecked ? 'Desmarcar todos' : 'Marcar todos'}
                        </button>
                        <ul className="border-app-border max-h-80 overflow-y-auto rounded-xl border px-4 py-2">
                            {products.map((product) => (
                                <li key={product.id}>
                                    <label className="flex cursor-pointer items-center gap-3 py-2 text-sm text-zinc-700">
                                        <input
                                            type="checkbox"
                                            checked={form.productIds.includes(
                                                product.id
                                            )}
                                            onChange={() =>
                                                toggleProduct(product.id)
                                            }
                                            className={checkboxClass}
                                        />
                                        <span className="min-w-0 break-words">
                                            {product.name}
                                            {!product.isActive && (
                                                <span className="text-zinc-400">
                                                    {' '}
                                                    (oculto)
                                                </span>
                                            )}
                                        </span>
                                    </label>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
                <FieldError
                    id="productIds-error"
                    message={errors.productIds}
                />
            </fieldset>

            <div className="border-app-border flex justify-end gap-3 border-t pt-6">
                <Link
                    to={`${base}/options`}
                    className="rounded-lg bg-zinc-100 px-6 py-2.5 font-medium text-zinc-600 transition-colors hover:bg-zinc-200"
                >
                    Cancelar
                </Link>
                <button
                    type="submit"
                    disabled={saving}
                    className="bg-app-orange rounded-lg px-6 py-2.5 font-medium text-white transition-colors hover:bg-orange-600 disabled:opacity-50"
                >
                    {saving ? 'Salvando...' : 'Salvar grupo'}
                </button>
            </div>
        </form>
    )
}

import { useState, type SubmitEvent } from 'react'
import toast from 'react-hot-toast'
import { Loader2Icon } from 'lucide-react'
import type { PanelStore } from '../../types'
import { errorMessage } from '../../services/api'
import { createStore } from '../../services/stores'
import { fieldErrorsFrom, inputClass } from '../../utils/form'
import { parsePrice } from '../../utils/pricing'
import { Field } from '../FormField'
import Modal from '../Modal'
import StoreCategorySelect from '../StoreCategorySelect'

// valor em reais, ou undefined quando o texto não é um valor
const readMoney = (text: string) => {
    const value = parsePrice(text.trim())
    return text.trim() !== '' && Number.isFinite(value) && value >= 0
        ? Math.round(value * 100) / 100
        : undefined
}

const MONEY_MESSAGE = 'Use um valor em reais, como 4,99.'

const STORE_FIELDS = [
    'name',
    'category',
    'phone',
    'deliveryFee',
    'freeDeliveryAbove',
    'minOrder',
] as const
type StoreField = (typeof STORE_FIELDS)[number]
type StoreErrors = Partial<Record<StoreField, string>>

const EMPTY_STORE: Record<StoreField, string> = {
    name: '',
    category: '',
    phone: '',
    deliveryFee: '4,99',
    freeDeliveryAbove: '',
    minOrder: '0',
}

// Cadastro de uma loja pelo ADMIN
export default function NewStoreModal({
    onClose,
    onCreated,
}: {
    onClose: () => void
    onCreated: (store: PanelStore) => void
}) {
    const [form, setForm] = useState(EMPTY_STORE)
    const [errors, setErrors] = useState<StoreErrors>({})
    const [saving, setSaving] = useState(false)

    const update = (field: StoreField, value: string) => {
        setForm((prev) => ({ ...prev, [field]: value }))
        setErrors((prev) => ({ ...prev, [field]: undefined }))
    }

    const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const deliveryFee = readMoney(form.deliveryFee)
        const minOrder = readMoney(form.minOrder || '0')
        const freeDeliveryAbove =
            form.freeDeliveryAbove.trim() === ''
                ? null
                : readMoney(form.freeDeliveryAbove)
        const found: StoreErrors = {}
        if (form.name.trim().length < 2) found.name = 'Informe o nome da loja.'
        if (form.category === '') found.category = 'Escolha a categoria.'
        if (deliveryFee === undefined) found.deliveryFee = MONEY_MESSAGE
        if (minOrder === undefined) found.minOrder = MONEY_MESSAGE
        if (freeDeliveryAbove === undefined)
            found.freeDeliveryAbove = MONEY_MESSAGE
        setErrors(found)
        if (
            Object.keys(found).length > 0 ||
            deliveryFee === undefined ||
            minOrder === undefined ||
            freeDeliveryAbove === undefined
        )
            return

        setSaving(true)
        try {
            const store = await createStore({
                name: form.name.trim(),
                category: form.category,
                phone: form.phone.trim(),
                deliveryFee,
                freeDeliveryAbove,
                minOrder,
            })
            toast.success(`${store.name} cadastrada!`)
            onCreated(store)
        } catch (error) {
            const fieldErrors = fieldErrorsFrom(error, STORE_FIELDS)
            if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors)
            else toast.error(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    const input = (field: StoreField, extra: object = {}) =>
        function render(props: object) {
            return (
                <input
                    {...props}
                    {...extra}
                    value={form[field]}
                    onChange={(e) => update(field, e.target.value)}
                    className={inputClass(errors[field])}
                />
            )
        }

    return (
        <Modal
            title="Nova loja"
            onClose={onClose}
            size="lg"
        >
            <form
                noValidate
                onSubmit={handleSubmit}
                className="space-y-4"
            >
                <p className="text-app-text-light text-sm">
                    A loja começa fechada e fora da vitrine, até a aprovação.
                    Depois, crie o login do lojista.
                </p>
                <Field
                    label="Nome da loja"
                    error={errors.name}
                >
                    {input('name', { maxLength: 80, autoFocus: true })}
                </Field>
                <Field
                    label="Categoria"
                    error={errors.category}
                >
                    {(props) => (
                        <StoreCategorySelect
                            {...props}
                            value={form.category}
                            error={errors.category}
                            onChange={(value) => update('category', value)}
                        />
                    )}
                </Field>
                <Field
                    label="Telefone"
                    error={errors.phone}
                    hint="Opcional."
                >
                    {input('phone', {
                        type: 'tel',
                        placeholder: '(00) 00000-0000',
                    })}
                </Field>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field
                        label="Taxa (R$)"
                        error={errors.deliveryFee}
                    >
                        {input('deliveryFee', { inputMode: 'decimal' })}
                    </Field>
                    <Field
                        label="Grátis acima de"
                        error={errors.freeDeliveryAbove}
                        hint="Vazio: nunca."
                    >
                        {input('freeDeliveryAbove', { inputMode: 'decimal' })}
                    </Field>
                    <Field
                        label="Mínimo (R$)"
                        error={errors.minOrder}
                    >
                        {input('minOrder', { inputMode: 'decimal' })}
                    </Field>
                </div>
                <button
                    type="submit"
                    disabled={saving}
                    className="bg-app-green hover:bg-app-green-light flex-center w-full gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-colors disabled:cursor-wait disabled:opacity-70"
                >
                    {saving && <Loader2Icon className="size-4 animate-spin" />}
                    {saving ? 'Cadastrando...' : 'Cadastrar loja'}
                </button>
            </form>
        </Modal>
    )
}

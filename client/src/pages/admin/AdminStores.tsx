import { useState, type SubmitEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
    BuildingIcon,
    Loader2Icon,
    MailIcon,
    PlusIcon,
} from 'lucide-react'
import type { PanelStore, StoreStatus } from '../../types'
import StoreReviewCard from '../../components/Admin/StoreReviewCard'
import { Field } from '../../components/FormField'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import Modal from '../../components/Modal'
import StoreCategorySelect from '../../components/StoreCategorySelect'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { createStore } from '../../services/stores'
import { createStoreManager, listStoreManagers } from '../../services/users'
import { PASSWORD_MIN_LENGTH } from '../../utils/account'
import { fieldErrorsFrom, inputClass } from '../../utils/form'
import { parsePrice } from '../../utils/pricing'

const submitClass =
    'bg-app-green hover:bg-app-green-light flex-center w-full gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-colors disabled:cursor-wait disabled:opacity-70'

// valor em reais, ou undefined quando o texto não é um valor
const readMoney = (text: string) => {
    const value = parsePrice(text.trim())
    return text.trim() !== '' && Number.isFinite(value) && value >= 0
        ? Math.round(value * 100) / 100
        : undefined
}

const MONEY_MESSAGE = 'Use um valor em reais, como 4,99.'

// --- Nova loja ---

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

function NewStoreModal({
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
        <Modal title="Nova loja" onClose={onClose} size="lg">
            <form noValidate onSubmit={handleSubmit} className="space-y-4">
                <p className="text-app-text-light text-sm">
                    A loja começa fechada e fora da vitrine, até a aprovação.
                    Depois, crie o login do lojista.
                </p>
                <Field label="Nome da loja" error={errors.name}>
                    {input('name', { maxLength: 80, autoFocus: true })}
                </Field>
                <Field label="Categoria" error={errors.category}>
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
                    <Field label="Taxa (R$)" error={errors.deliveryFee}>
                        {input('deliveryFee', { inputMode: 'decimal' })}
                    </Field>
                    <Field
                        label="Grátis acima de"
                        error={errors.freeDeliveryAbove}
                        hint="Vazio: nunca."
                    >
                        {input('freeDeliveryAbove', { inputMode: 'decimal' })}
                    </Field>
                    <Field label="Mínimo (R$)" error={errors.minOrder}>
                        {input('minOrder', { inputMode: 'decimal' })}
                    </Field>
                </div>
                <button type="submit" disabled={saving} className={submitClass}>
                    {saving && <Loader2Icon className="size-4 animate-spin" />}
                    {saving ? 'Cadastrando...' : 'Cadastrar loja'}
                </button>
            </form>
        </Modal>
    )
}

// --- Logins de uma loja ---

const MANAGER_FIELDS = ['name', 'email', 'password', 'phone'] as const
type ManagerField = (typeof MANAGER_FIELDS)[number]
type ManagerErrors = Partial<Record<ManagerField, string>>

const EMPTY_MANAGER: Record<ManagerField, string> = {
    name: '',
    email: '',
    password: '',
    phone: '',
}

function ManagersModal({
    store,
    onClose,
}: {
    store: PanelStore
    onClose: () => void
}) {
    const { data, error, reload, mutate } = useRemoteData(
        `store-managers:${store.id}`,
        (signal) => listStoreManagers(store.id, signal)
    )
    const [form, setForm] = useState(EMPTY_MANAGER)
    const [errors, setErrors] = useState<ManagerErrors>({})
    const [saving, setSaving] = useState(false)

    const update = (field: ManagerField, value: string) => {
        setForm((prev) => ({ ...prev, [field]: value }))
        setErrors((prev) => ({ ...prev, [field]: undefined }))
    }

    const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const found: ManagerErrors = {}
        if (form.name.trim().length < 2) found.name = 'Informe o nome.'
        if (!form.email.includes('@')) found.email = 'Informe um e-mail.'
        if (form.password.length < PASSWORD_MIN_LENGTH)
            found.password = `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`
        if (form.phone.trim() === '') found.phone = 'Informe o telefone.'
        setErrors(found)
        if (Object.keys(found).length > 0) return

        setSaving(true)
        try {
            const user = await createStoreManager({
                name: form.name.trim(),
                email: form.email.trim(),
                password: form.password,
                phone: form.phone.trim(),
                storeId: store.id,
            })
            mutate((page) => ({
                ...page,
                items: [user, ...page.items],
                total: page.total + 1,
            }))
            setForm(EMPTY_MANAGER)
            toast.success(`Login de ${user.name} criado!`)
        } catch (error) {
            const fieldErrors = fieldErrorsFrom(error, MANAGER_FIELDS)
            if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors)
            else toast.error(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    const input = (field: ManagerField, extra: object = {}) =>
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

    const renderList = () => {
        if (error !== undefined)
            return (
                <LoadError
                    title="Não foi possível carregar os logins"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            )
        if (!data) return <Loading />
        if (data.items.length === 0)
            return (
                <p className="text-sm text-zinc-500">
                    Nenhum login ainda: o lojista não consegue entrar.
                </p>
            )
        return (
            <ul className="divide-app-border divide-y text-sm">
                {data.items.map((user) => (
                    <li key={user.id} className="py-2">
                        <p className="font-medium text-zinc-900">
                            {user.name}
                            {!user.isActive && (
                                <span className="ml-2 text-xs text-zinc-400">
                                    (inativo)
                                </span>
                            )}
                        </p>
                        <p className="text-app-text-light flex items-center gap-1.5">
                            <MailIcon className="size-3.5" /> {user.email}
                        </p>
                    </li>
                ))}
            </ul>
        )
    }

    return (
        <Modal title={`Logins · ${store.name}`} onClose={onClose} size="lg">
            <div className="space-y-6">
                {renderList()}
                <form
                    noValidate
                    onSubmit={handleSubmit}
                    className="border-app-border space-y-3 border-t pt-5"
                >
                    <h3 className="font-semibold text-zinc-900">
                        Novo login
                    </h3>
                    <p className="text-app-text-light text-xs">
                        Dono ou atendente: todo login da loja pode fazer o
                        mesmo no painel. Passe a senha à pessoa por um canal
                        seguro.
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field label="Nome" error={errors.name}>
                            {input('name', { autoComplete: 'off' })}
                        </Field>
                        <Field label="Telefone" error={errors.phone}>
                            {input('phone', {
                                type: 'tel',
                                placeholder: '(00) 00000-0000',
                            })}
                        </Field>
                        <Field label="E-mail" error={errors.email}>
                            {input('email', {
                                type: 'email',
                                autoComplete: 'off',
                            })}
                        </Field>
                        <Field
                            label="Senha inicial"
                            error={errors.password}
                            hint={`Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}
                        >
                            {input('password', {
                                type: 'password',
                                autoComplete: 'new-password',
                            })}
                        </Field>
                    </div>
                    <button
                        type="submit"
                        disabled={saving}
                        className={submitClass}
                    >
                        {saving && (
                            <Loader2Icon className="size-4 animate-spin" />
                        )}
                        {saving ? 'Criando...' : 'Criar login'}
                    </button>
                </form>
            </div>
        </Modal>
    )
}

// --- Página ---

type Dialog = { kind: 'new' } | { kind: 'managers'; store: PanelStore } | null

// abas da lista, na ordem em que o ADMIN trabalha
const TABS: { status: StoreStatus; label: string; empty: string }[] = [
    {
        status: 'PENDING',
        label: 'Aguardando',
        empty: 'Nenhuma inscrição esperando a aprovação.',
    },
    { status: 'ACTIVE', label: 'Na vitrine', empty: 'Nenhuma loja na vitrine.' },
    {
        status: 'SUSPENDED',
        label: 'Suspensas',
        empty: 'Nenhuma loja suspensa.',
    },
    {
        status: 'REJECTED',
        label: 'Recusadas',
        empty: 'Nenhuma inscrição recusada.',
    },
]

// Lojas da plataforma (só ADMIN): aprovar as inscrições, suspender e
// reativar lojas, cadastrar loja e dar acesso ao lojista
export default function AdminStores() {
    const { stores, storeId, selectStore, reloadStores, storeSaved } =
        usePanelStore()
    const navigate = useNavigate()
    const [dialog, setDialog] = useState<Dialog>(null)
    // com inscrições esperando, começa por elas
    const [tab, setTab] = useState<StoreStatus>(() =>
        stores.some((store) => store.status === 'PENDING')
            ? 'PENDING'
            : 'ACTIVE'
    )

    const openPanel = (store: PanelStore) => {
        selectStore(store.id)
        navigate('/admin')
    }

    // a loja aberta no painel também muda; a lista recarrega com o checklist
    const handleChanged = (store: PanelStore) => {
        if (store.id === storeId) storeSaved(store)
        reloadStores()
    }

    const count = (status: StoreStatus) =>
        stores.filter((store) => store.status === status).length
    const current = TABS.find((item) => item.status === tab) ?? TABS[0]
    const visible = stores.filter((store) => store.status === current.status)

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="flex items-center gap-2 text-xl font-semibold text-zinc-900">
                        <BuildingIcon className="text-app-green size-5" />
                        Lojas
                    </h1>
                    <p className="text-app-text-light text-sm">
                        {stores.length} cadastrada
                        {stores.length === 1 ? '' : 's'}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setDialog({ kind: 'new' })}
                    className="bg-app-green flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-950"
                >
                    <PlusIcon className="size-4" /> Nova loja
                </button>
            </div>

            <div
                role="tablist"
                aria-label="Situação das lojas"
                className="no-scrollbar flex gap-2 overflow-x-auto"
            >
                {TABS.map((item) => {
                    const selected = item.status === current.status
                    return (
                        <button
                            key={item.status}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            onClick={() => setTab(item.status)}
                            className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                                selected
                                    ? 'bg-app-green text-white'
                                    : 'border-app-border border bg-white text-zinc-600 hover:bg-orange-50'
                            }`}
                        >
                            {item.label}
                            <span
                                className={`rounded-full px-2 text-xs ${
                                    selected
                                        ? 'bg-white/20'
                                        : item.status === 'PENDING' &&
                                            count(item.status) > 0
                                          ? 'bg-app-orange text-white'
                                          : 'bg-zinc-100'
                                }`}
                            >
                                {count(item.status)}
                            </span>
                        </button>
                    )
                })}
            </div>

            {visible.length === 0 ? (
                <p className="border-app-border text-app-text-light rounded-2xl border bg-white p-8 text-center text-sm">
                    {current.empty}
                </p>
            ) : (
                <ul className="space-y-3">
                    {visible.map((store) => (
                        <StoreReviewCard
                            key={store.id}
                            store={store}
                            isCurrent={store.id === storeId}
                            onChanged={handleChanged}
                            onManagers={() =>
                                setDialog({ kind: 'managers', store })
                            }
                            onOpenPanel={() => openPanel(store)}
                        />
                    ))}
                </ul>
            )}

            {dialog?.kind === 'new' && (
                <NewStoreModal
                    onClose={() => setDialog(null)}
                    onCreated={(store) => {
                        reloadStores()
                        setTab('PENDING')
                        setDialog({ kind: 'managers', store })
                    }}
                />
            )}
            {dialog?.kind === 'managers' && (
                <ManagersModal
                    store={dialog.store}
                    onClose={() => setDialog(null)}
                />
            )}
        </div>
    )
}

import { useState, type SubmitEvent } from 'react'
import toast from 'react-hot-toast'
import { Loader2Icon, MapPinIcon, PowerIcon, StoreIcon } from 'lucide-react'
import type { PanelStore } from '../../types'
import LocationFields from '../../components/Address/LocationFields'
import PaymentAccountCard from '../../components/Admin/PaymentAccountCard'
import PhotoField from '../../components/Admin/PhotoField'
import { Field } from '../../components/FormField'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import StoreCategorySelect from '../../components/StoreCategorySelect'
import { usePanelStore } from '../../context/usePanelStore'
import { ApiError, errorMessage } from '../../services/api'
import { uploadImage } from '../../services/images'
import { saveStoreLocation, updateStore } from '../../services/stores'
import {
    composeAddress,
    EMPTY_LOCATION,
    formatZip,
    locationErrorsFromApi,
    maskZip,
    parseAddress,
    validateLocation,
    type LocationDraft,
    type LocationErrors,
} from '../../utils/address'
import { fieldErrorsFrom, inputClass, isHttpUrl } from '../../utils/form'
import type { PickedPhoto } from '../../utils/photo'
import { parsePrice } from '../../utils/pricing'
import { STORE_STATUS_LABELS } from '../../utils/stores'

const cardClass = 'border-app-border max-w-2xl rounded-2xl border bg-white p-6'
const buttonClass =
    'bg-app-green hover:bg-app-green-light flex-center w-full gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-colors disabled:cursor-wait disabled:opacity-70 sm:w-auto sm:px-8'

// --- Dados e entrega ---

const SETTINGS_FIELDS = [
    'name',
    'category',
    'phone',
    'description',
    'logo',
    'deliveryFee',
    'freeDeliveryAbove',
    'minOrder',
] as const
type SettingsField = (typeof SETTINGS_FIELDS)[number]
type SettingsDraft = Record<SettingsField, string>
type SettingsErrors = Partial<Record<SettingsField, string>>

// reais como o lojista digita: 4,99
const toMoneyText = (value: number) => value.toFixed(2).replace('.', ',')

const toSettingsDraft = (store: PanelStore): SettingsDraft => ({
    name: store.name,
    category: store.category,
    phone: store.phone,
    description: store.description,
    logo: store.logo,
    deliveryFee: toMoneyText(store.deliveryFee),
    freeDeliveryAbove:
        store.freeDeliveryAbove === null
            ? ''
            : toMoneyText(store.freeDeliveryAbove),
    minOrder: toMoneyText(store.minOrder),
})

// valor em reais, ou undefined quando o texto não é um valor
const readMoney = (text: string) => {
    const value = parsePrice(text.trim())
    return text.trim() !== '' && Number.isFinite(value) && value >= 0
        ? Math.round(value * 100) / 100
        : undefined
}

const MONEY_MESSAGE = 'Use um valor em reais, como 4,99.'

function SettingsForm({
    store,
    onSaved,
}: {
    store: PanelStore
    onSaved: (store: PanelStore) => void
}) {
    const [draft, setDraft] = useState(() => toSettingsDraft(store))
    // logo escolhida no aparelho: só vai para a API ao salvar
    const [photo, setPhoto] = useState<PickedPhoto | null>(null)
    const [preparingPhoto, setPreparingPhoto] = useState(false)
    const [errors, setErrors] = useState<SettingsErrors>({})
    const [saving, setSaving] = useState(false)

    const update = (field: SettingsField, value: string) => {
        setDraft((prev) => ({ ...prev, [field]: value }))
        setErrors((prev) => ({ ...prev, [field]: undefined }))
    }

    const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const deliveryFee = readMoney(draft.deliveryFee)
        const minOrder = readMoney(draft.minOrder || '0')
        // vazio: a entrega nunca é grátis
        const freeDeliveryAbove =
            draft.freeDeliveryAbove.trim() === ''
                ? null
                : readMoney(draft.freeDeliveryAbove)
        const found: SettingsErrors = {}
        if (draft.name.trim().length < 2) found.name = 'Informe o nome da loja.'
        if (draft.category === '') found.category = 'Escolha a categoria.'
        if (!photo && draft.logo.trim() !== '' && !isHttpUrl(draft.logo))
            found.logo = 'Informe um link http(s) de imagem.'
        if (deliveryFee === undefined) found.deliveryFee = MONEY_MESSAGE
        if (minOrder === undefined) found.minOrder = MONEY_MESSAGE
        if (freeDeliveryAbove === undefined)
            found.freeDeliveryAbove = MONEY_MESSAGE
        setErrors(found)
        if (Object.keys(found).length > 0) {
            toast.error('Confira os campos marcados.')
            return
        }

        setSaving(true)
        try {
            let logo = draft.logo.trim()
            if (photo) {
                logo = await uploadImage(photo.blob, store.id)
                // se salvar falhar, a próxima tentativa não envia a foto de novo
                update('logo', logo)
                setPhoto(null)
            }
            const saved = await updateStore(store.id, {
                name: draft.name.trim(),
                category: draft.category,
                phone: draft.phone.trim(),
                description: draft.description.trim(),
                logo,
                deliveryFee,
                freeDeliveryAbove,
                minOrder,
            })
            toast.success('Dados da loja salvos!')
            onSaved(saved)
        } catch (error) {
            const fieldErrors: SettingsErrors = {
                ...fieldErrorsFrom(error, SETTINGS_FIELDS),
            }
            // recusa do envio da foto (/api/images)
            const { image } = fieldErrorsFrom(error, ['image'])
            if (image) fieldErrors.logo = image
            if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors)
            else toast.error(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    const textInput = (field: SettingsField, extra: object = {}) =>
        function render(props: object) {
            return (
                <input
                    {...props}
                    {...extra}
                    value={draft[field]}
                    onChange={(e) => update(field, e.target.value)}
                    className={inputClass(errors[field])}
                />
            )
        }

    return (
        <form
            noValidate
            onSubmit={handleSubmit}
            className={`${cardClass} space-y-4`}
        >
            <h2 className="font-semibold text-zinc-900">Dados e entrega</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                    label="Nome da loja"
                    error={errors.name}
                >
                    {textInput('name', {
                        maxLength: 80,
                        autoComplete: 'organization',
                    })}
                </Field>
                <Field
                    label="Telefone"
                    error={errors.phone}
                    hint="Opcional: para o cliente falar com a loja."
                >
                    {textInput('phone', {
                        type: 'tel',
                        autoComplete: 'tel',
                        placeholder: '(00) 00000-0000',
                    })}
                </Field>
            </div>
            <Field
                label="Categoria"
                error={errors.category}
                hint="Onde os clientes encontram a loja e os produtos dela."
            >
                {(props) => (
                    <StoreCategorySelect
                        {...props}
                        value={draft.category}
                        error={errors.category}
                        onChange={(value) => update('category', value)}
                    />
                )}
            </Field>
            <Field
                label="Descrição"
                error={errors.description}
                hint="Opcional: o que a loja vende, em uma ou duas frases."
            >
                {(props) => (
                    <textarea
                        {...props}
                        rows={3}
                        maxLength={500}
                        value={draft.description}
                        onChange={(e) => update('description', e.target.value)}
                        className={`${inputClass(errors.description)} resize-y`}
                    />
                )}
            </Field>
            <PhotoField
                label="Logo"
                linkLabel="Logo (link da imagem)"
                hint="Opcional: aparece na vitrine. Sem logo, vale a inicial do nome."
                error={errors.logo}
                url={draft.logo}
                onUrlChange={(url) => update('logo', url)}
                photo={photo}
                preparing={preparingPhoto}
                onPreparingChange={setPreparingPhoto}
                onPhotoChange={(picked) => {
                    setPhoto(picked)
                    setErrors((prev) => ({ ...prev, logo: undefined }))
                }}
                removable
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field
                    label="Taxa de entrega (R$)"
                    error={errors.deliveryFee}
                    hint="0 para entrega grátis."
                >
                    {textInput('deliveryFee', { inputMode: 'decimal' })}
                </Field>
                <Field
                    label="Grátis acima de (R$)"
                    error={errors.freeDeliveryAbove}
                    hint="Vazio: sempre cobra a taxa."
                >
                    {textInput('freeDeliveryAbove', { inputMode: 'decimal' })}
                </Field>
                <Field
                    label="Pedido mínimo (R$)"
                    error={errors.minOrder}
                    hint="0 para não ter mínimo."
                >
                    {textInput('minOrder', { inputMode: 'decimal' })}
                </Field>
            </div>
            <button
                type="submit"
                disabled={saving || preparingPhoto}
                className={buttonClass}
            >
                {saving && <Loader2Icon className="size-4 animate-spin" />}
                {saving ? 'Salvando...' : 'Salvar dados da loja'}
            </button>
        </form>
    )
}

// --- Aberta ou fechada ---

function OpenToggle({
    store,
    onSaved,
}: {
    store: PanelStore
    onSaved: (store: PanelStore) => void
}) {
    const [saving, setSaving] = useState(false)

    const toggle = async () => {
        setSaving(true)
        try {
            const saved = await updateStore(store.id, { isOpen: !store.isOpen })
            toast.success(saved.isOpen ? 'Loja aberta!' : 'Loja fechada.')
            onSaved(saved)
        } catch (error) {
            toast.error(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    return (
        <div
            className={`${cardClass} flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}
        >
            <div>
                <p className="flex items-center gap-2 font-semibold text-zinc-900">
                    <span
                        aria-hidden
                        className={`size-2.5 rounded-full ${store.isOpen ? 'bg-green-500' : 'bg-zinc-400'}`}
                    />
                    {store.isOpen ? 'Aberta agora' : 'Fechada agora'}
                </p>
                <p className="text-app-text-light text-sm">
                    {!store.isOpen
                        ? 'Ninguém consegue fazer pedidos até a loja abrir.'
                        : store.status === 'ACTIVE'
                          ? 'A loja está recebendo pedidos.'
                          : store.status === 'PENDING'
                            ? 'Os pedidos começam quando a plataforma aprovar a loja.'
                            : 'A loja está fora da vitrine e não recebe pedidos.'}
                </p>
            </div>
            <button
                type="button"
                onClick={toggle}
                disabled={saving}
                className={`flex-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors disabled:cursor-wait disabled:opacity-70 ${
                    store.isOpen
                        ? 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                        : 'bg-app-green hover:bg-app-green-light text-white'
                }`}
            >
                {saving ? (
                    <Loader2Icon className="size-4 animate-spin" />
                ) : (
                    <PowerIcon className="size-4" />
                )}
                {store.isOpen ? 'Fechar a loja' : 'Abrir a loja'}
            </button>
        </div>
    )
}

// --- Endereço ---

const toLocationDraft = (store: PanelStore): LocationDraft =>
    store.location
        ? {
              ...parseAddress(store.location.address),
              zip: maskZip(store.location.zip),
              city: store.location.city,
              state: store.location.state,
              lat: store.location.lat,
              lng: store.location.lng,
          }
        : EMPTY_LOCATION

function LocationForm({
    store,
    onSaved,
}: {
    store: PanelStore
    onSaved: (store: PanelStore) => void
}) {
    const [draft, setDraft] = useState(() => toLocationDraft(store))
    const [errors, setErrors] = useState<LocationErrors>({})
    const [saving, setSaving] = useState(false)

    const update = (changes: Partial<LocationDraft>) => {
        setDraft((prev) => ({ ...prev, ...changes }))
        setErrors((prev) => {
            const next = { ...prev }
            for (const key of Object.keys(changes))
                delete next[
                    (key === 'lng' ? 'lat' : key) as keyof LocationDraft
                ]
            return next
        })
    }

    const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const found = validateLocation(draft)
        setErrors(found)
        if (Object.keys(found).length > 0) {
            toast.error('Confira os campos marcados.')
            return
        }
        setSaving(true)
        try {
            const saved = await saveStoreLocation(store.id, {
                address: composeAddress(draft),
                city: draft.city.trim(),
                state: draft.state,
                zip: draft.zip.replace(/\D/g, ''),
                lat: draft.lat!,
                lng: draft.lng!,
            })
            toast.success('Endereço da loja salvo!')
            onSaved(saved)
        } catch (error) {
            const details =
                error instanceof ApiError && error.code === 'VALIDATION_ERROR'
                    ? (error.details ?? {})
                    : {}
            const fieldErrors = locationErrorsFromApi(details)
            if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors)
            else toast.error(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    const { location } = store
    return (
        <form
            noValidate
            onSubmit={handleSubmit}
            className={`${cardClass} space-y-4`}
        >
            <div>
                <h2 className="flex items-center gap-2 font-semibold text-zinc-900">
                    <MapPinIcon className="text-app-green size-4" />
                    Endereço
                </h2>
                <p className="text-app-text-light text-sm">
                    As rotas até a casa dos clientes saem daqui. Marque no mapa
                    a porta por onde o entregador sai.
                </p>
            </div>
            {location ? (
                <p className="text-app-text text-sm">
                    Atual: {location.address}, {location.city} -{' '}
                    {location.state} · CEP {formatZip(location.zip)}
                </p>
            ) : (
                <p
                    role="status"
                    className="rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-800"
                >
                    A loja ainda não tem endereço: sem ele, o cliente não vê a
                    rota até a casa dele.
                </p>
            )}
            <LocationFields
                value={draft}
                onChange={update}
                errors={errors}
                showStore={false}
            />
            <button
                type="submit"
                disabled={saving}
                className={buttonClass}
            >
                {saving && <Loader2Icon className="size-4 animate-spin" />}
                {saving ? 'Salvando...' : 'Salvar endereço da loja'}
            </button>
        </form>
    )
}

// "Minha loja": o lojista (ou o ADMIN, na loja escolhida) cuida dos dados,
// da entrega, do horário e do endereço da loja aberta no painel
export default function AdminStore() {
    const { store, storeError, reloadStore, storeSaved } = usePanelStore()

    if (storeError !== undefined && !store) {
        return (
            <LoadError
                title="Não foi possível carregar a loja"
                message={errorMessage(storeError)}
                onRetry={reloadStore}
            />
        )
    }
    if (!store) return <Loading />

    return (
        <div className="space-y-6">
            <div>
                <h1 className="flex items-center gap-2 text-xl font-semibold text-zinc-900">
                    <StoreIcon className="text-app-green size-5" />
                    Minha loja
                </h1>
                <p className="text-app-text-light text-sm">
                    {STORE_STATUS_LABELS[store.status]}
                </p>
            </div>

            {store.status === 'PENDING' && (
                <p
                    role="status"
                    className="max-w-2xl rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-800"
                >
                    A loja ainda não aparece na vitrine: ela espera a aprovação
                    da plataforma. Enquanto isso, cadastre os produtos, os
                    entregadores e o endereço (sem o endereço no mapa a loja não
                    pode ser aprovada).
                </p>
            )}
            {store.status === 'SUSPENDED' && (
                <div
                    role="status"
                    className="max-w-2xl space-y-1 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                    <p>
                        A loja foi tirada da vitrine pela plataforma e não
                        recebe pedidos novos. Os pedidos em andamento continuam.
                        Fale com a plataforma para voltar.
                    </p>
                    {store.statusReason && (
                        <p>
                            <span className="font-medium">Motivo:</span>{' '}
                            {store.statusReason}
                        </p>
                    )}
                </div>
            )}
            {store.status === 'REJECTED' && (
                <div
                    role="status"
                    className="max-w-2xl space-y-1 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                    <p>
                        A inscrição da loja não foi aprovada. Fale com a
                        plataforma se quiser conversar sobre isso.
                    </p>
                    {store.statusReason && (
                        <p>
                            <span className="font-medium">Motivo:</span>{' '}
                            {store.statusReason}
                        </p>
                    )}
                </div>
            )}

            <OpenToggle
                store={store}
                onSaved={storeSaved}
            />
            <PaymentAccountCard
                key={store.id}
                storeId={store.id}
            />
            {/* salvar remonta o formulário com os dados salvos; abrir ou
                fechar a loja não apaga o que está sendo digitado no outro */}
            <SettingsForm
                key={JSON.stringify(toSettingsDraft(store))}
                store={store}
                onSaved={storeSaved}
            />
            <LocationForm
                key={JSON.stringify(store.location)}
                store={store}
                onSaved={storeSaved}
            />
        </div>
    )
}

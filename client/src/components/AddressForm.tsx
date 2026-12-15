import {
    useId,
    useState,
    type ReactNode,
    type SubmitEvent,
} from 'react'
import toast from 'react-hot-toast'
import { CrosshairIcon, Loader2Icon, MapPinCheckIcon } from 'lucide-react'
import type { Address, AddressInput } from '../types'
import { ApiError, errorMessage } from '../services/api'
import {
    createAddress,
    updateAddress,
    type AddressChange,
} from '../services/addresses'
import { BRAZILIAN_STATES, maskZip } from '../utils/address'
import {
    GEOLOCATION_SUPPORTED,
    geolocationErrorMessage,
    getCurrentPosition,
    toGeoPoint,
} from '../utils/geolocation'
import Modal from './Modal'

type FieldErrors = Partial<Record<keyof AddressInput, string>>

const FIELDS: (keyof AddressInput)[] = [
    'label',
    'address',
    'city',
    'state',
    'zip',
    'isDefault',
    'lat',
]

const toForm = (address?: Address | null): AddressInput => ({
    label: address?.label ?? '',
    address: address?.address ?? '',
    city: address?.city ?? '',
    state: address?.state ?? '',
    zip: address ? maskZip(address.zip) : '',
    isDefault: address?.isDefault ?? false,
    lat: address?.lat ?? null,
    lng: address?.lng ?? null,
})

// as mesmas regras da API, para avisar antes de enviar
const validate = (form: AddressInput): FieldErrors => {
    const errors: FieldErrors = {}
    if (!form.label.trim()) errors.label = 'Dê um nome ao endereço.'
    if (form.address.trim().length < 5)
        errors.address = 'Informe a rua, o número e o bairro.'
    if (form.city.trim().length < 2) errors.city = 'Informe a cidade.'
    if (!form.state) errors.state = 'Escolha o estado.'
    if (form.zip.replace(/\D/g, '').length !== 8)
        errors.zip = 'O CEP tem 8 dígitos.'
    return errors
}

// erros da API que pertencem a um campo do formulário
const fieldErrorsFrom = (error: unknown): FieldErrors => {
    if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR')
        return {}
    const errors: FieldErrors = {}
    for (const field of FIELDS) {
        const message = error.details?.[field]
        if (message) errors[field] = message
    }
    return errors
}

const inputClass = (error?: string) =>
    `w-full rounded-xl border bg-white px-4 py-2.5 text-sm outline-none ${
        error ? 'border-app-error' : 'border-app-border focus:border-app-green'
    }`

interface FieldProps {
    label: string
    error?: string
    className?: string
    children: (props: {
        id: string
        'aria-invalid': boolean
        'aria-describedby'?: string
    }) => ReactNode
}

const Field = ({ label, error, className, children }: FieldProps) => {
    const id = useId()
    return (
        <div className={className}>
            <label
                htmlFor={id}
                className="text-app-green mb-1.5 block text-sm font-medium"
            >
                {label}
            </label>
            {children({
                id,
                'aria-invalid': Boolean(error),
                'aria-describedby': error ? `${id}-error` : undefined,
            })}
            {error && (
                <p
                    id={`${id}-error`}
                    className="text-app-error mt-1 text-xs"
                >
                    {error}
                </p>
            )}
        </div>
    )
}

interface AddressFormProps {
    // endereço em edição; sem ele, cadastra um novo
    address?: Address | null
    // sem endereços salvos: o novo vira o padrão de qualquer jeito
    isFirst?: boolean
    submitLabel?: string
    onClose: () => void
    onSaved: (change: AddressChange) => void
}

const AddressForm = ({
    address,
    isFirst = false,
    submitLabel,
    onClose,
    onSaved,
}: AddressFormProps) => {
    const [form, setForm] = useState<AddressInput>(() => toForm(address))
    const [errors, setErrors] = useState<FieldErrors>({})
    const [saving, setSaving] = useState(false)
    const [locating, setLocating] = useState(false)
    // precisão do GPS (em metros) da localização marcada agora
    const [accuracy, setAccuracy] = useState<number | null>(null)
    const hasLocation = form.lat !== null && form.lng !== null

    // o padrão só deixa de ser padrão quando outro é marcado
    const defaultLocked = isFirst || Boolean(address?.isDefault)

    const update = (changes: Partial<AddressInput>) => {
        setForm((prev) => ({ ...prev, ...changes }))
        // o aviso do campo some quando ele é corrigido
        setErrors((prev) => {
            const next = { ...prev }
            for (const key of Object.keys(changes))
                delete next[key as keyof AddressInput]
            return next
        })
    }

    // marca o destino no mapa da entrega com o GPS do aparelho
    const markLocation = async () => {
        setLocating(true)
        try {
            const position = await getCurrentPosition()
            update(toGeoPoint(position))
            setAccuracy(Math.round(position.coords.accuracy))
        } catch (error) {
            setErrors((prev) => ({
                ...prev,
                lat:
                    error instanceof GeolocationPositionError
                        ? geolocationErrorMessage(error)
                        : 'Não foi possível descobrir sua localização agora.',
            }))
        } finally {
            setLocating(false)
        }
    }

    const clearLocation = () => {
        update({ lat: null, lng: null })
        setAccuracy(null)
    }

    const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const found = validate(form)
        setErrors(found)
        if (Object.keys(found).length > 0) return

        const input: AddressInput = {
            label: form.label.trim(),
            address: form.address.trim(),
            city: form.city.trim(),
            state: form.state,
            zip: form.zip.replace(/\D/g, ''),
            isDefault: form.isDefault || defaultLocked,
            lat: form.lat,
            lng: form.lng,
        }
        setSaving(true)
        try {
            const change = address
                ? await updateAddress(address.id, input)
                : await createAddress(input)
            toast.success(address ? 'Endereço atualizado!' : 'Endereço salvo!')
            onSaved(change)
        } catch (error) {
            const fieldErrors = fieldErrorsFrom(error)
            if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors)
            else toast.error(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    return (
        <Modal
            title={address ? 'Editar endereço' : 'Novo endereço'}
            // fechar no meio do envio deixaria a resposta sem tela
            onClose={saving ? () => undefined : onClose}
            size="lg"
        >
            <form
                noValidate
                onSubmit={handleSubmit}
                className="space-y-4"
            >
                <Field
                    label="Nome do endereço"
                    error={errors.label}
                >
                    {(props) => (
                        <input
                            {...props}
                            type="text"
                            maxLength={40}
                            placeholder="Casa, Trabalho..."
                            className={inputClass(errors.label)}
                            value={form.label}
                            onChange={(e) => update({ label: e.target.value })}
                        />
                    )}
                </Field>
                <Field
                    label="Rua, número e bairro"
                    error={errors.address}
                >
                    {(props) => (
                        <input
                            {...props}
                            type="text"
                            maxLength={200}
                            autoComplete="street-address"
                            placeholder="Ex: Rua das Flores, 120, Centro"
                            className={inputClass(errors.address)}
                            value={form.address}
                            onChange={(e) =>
                                update({ address: e.target.value })
                            }
                        />
                    )}
                </Field>
                <div className="grid grid-cols-2 gap-3">
                    <Field
                        label="Cidade"
                        error={errors.city}
                    >
                        {(props) => (
                            <input
                                {...props}
                                type="text"
                                maxLength={100}
                                autoComplete="address-level2"
                                placeholder="Ex: Teófilo Otoni"
                                className={inputClass(errors.city)}
                                value={form.city}
                                onChange={(e) =>
                                    update({ city: e.target.value })
                                }
                            />
                        )}
                    </Field>
                    <Field
                        label="Estado"
                        error={errors.state}
                    >
                        {(props) => (
                            <select
                                {...props}
                                autoComplete="address-level1"
                                className={inputClass(errors.state)}
                                value={form.state}
                                onChange={(e) =>
                                    update({ state: e.target.value })
                                }
                            >
                                <option value="">Escolha</option>
                                {BRAZILIAN_STATES.map((state) => (
                                    <option
                                        key={state.uf}
                                        value={state.uf}
                                    >
                                        {state.name}
                                    </option>
                                ))}
                            </select>
                        )}
                    </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <Field
                        label="CEP"
                        error={errors.zip}
                    >
                        {(props) => (
                            <input
                                {...props}
                                type="text"
                                inputMode="numeric"
                                autoComplete="postal-code"
                                placeholder="00000-000"
                                className={inputClass(errors.zip)}
                                value={form.zip}
                                onChange={(e) =>
                                    update({ zip: maskZip(e.target.value) })
                                }
                            />
                        )}
                    </Field>
                    <div className="flex items-end pb-1">
                        <label className="flex cursor-pointer items-center gap-2 has-[:disabled]:cursor-default">
                            <input
                                type="checkbox"
                                checked={form.isDefault || defaultLocked}
                                disabled={defaultLocked}
                                onChange={(e) =>
                                    update({ isDefault: e.target.checked })
                                }
                            />
                            <span className="text-app-text text-sm">
                                Endereço padrão
                            </span>
                        </label>
                    </div>
                </div>
                {defaultLocked && (
                    <p className="text-app-text-light text-xs">
                        {isFirst
                            ? 'O primeiro endereço é o padrão.'
                            : 'Para trocar o padrão, marque outro endereço como padrão.'}
                    </p>
                )}

                <div className="border-app-border rounded-xl border p-3">
                    <p className="text-app-green text-sm font-medium">
                        Localização no mapa{' '}
                        <span className="text-app-text-light font-normal">
                            (opcional)
                        </span>
                    </p>
                    {hasLocation ? (
                        <div className="mt-2 flex items-center justify-between gap-3">
                            <p className="flex items-center gap-1.5 text-sm text-green-700">
                                <MapPinCheckIcon
                                    aria-hidden="true"
                                    className="size-4 shrink-0"
                                />
                                {accuracy === null
                                    ? 'Localização marcada'
                                    : `Localização marcada (precisão de ±${accuracy} m)`}
                            </p>
                            <button
                                type="button"
                                onClick={clearLocation}
                                className="text-app-text-light hover:text-app-error text-xs underline"
                            >
                                Remover
                            </button>
                        </div>
                    ) : (
                        <>
                            <p className="text-app-text-light mt-0.5 text-xs">
                                {GEOLOCATION_SUPPORTED
                                    ? 'Se você está neste endereço agora, marque pelo GPS do aparelho para o mapa da entrega mostrar o destino.'
                                    : 'Este navegador não informa a localização.'}
                            </p>
                            {GEOLOCATION_SUPPORTED && (
                                <button
                                    type="button"
                                    onClick={markLocation}
                                    disabled={locating}
                                    className="border-app-border hover:bg-app-cream text-app-green mt-2 flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm font-medium transition-colors disabled:cursor-wait disabled:opacity-60"
                                >
                                    {locating ? (
                                        <Loader2Icon className="size-4 animate-spin" />
                                    ) : (
                                        <CrosshairIcon className="size-4" />
                                    )}
                                    {locating
                                        ? 'Localizando...'
                                        : 'Usar minha localização atual'}
                                </button>
                            )}
                        </>
                    )}
                    {errors.lat && (
                        <p
                            role="alert"
                            className="text-app-error mt-2 text-xs"
                        >
                            {errors.lat}
                        </p>
                    )}
                </div>

                <button
                    type="submit"
                    disabled={saving}
                    className="bg-app-green hover:bg-app-green-light flex-center mt-2 w-full gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-colors active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
                >
                    {saving && <Loader2Icon className="size-4 animate-spin" />}
                    {saving
                        ? 'Salvando...'
                        : (submitLabel ??
                          (address ? 'Salvar alterações' : 'Salvar endereço'))}
                </button>
            </form>
        </Modal>
    )
}

export default AddressForm

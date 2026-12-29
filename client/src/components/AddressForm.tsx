import { useState, type SubmitEvent } from 'react'
import toast from 'react-hot-toast'
import { Loader2Icon } from 'lucide-react'
import type { Address, AddressInput } from '../types'
import { ApiError, errorMessage } from '../services/api'
import {
    createAddress,
    updateAddress,
    type AddressChange,
} from '../services/addresses'
import {
    composeAddress,
    EMPTY_LOCATION,
    locationErrorsFromApi,
    maskZip,
    parseAddress,
    validateLocation,
    type LocationDraft,
    type LocationErrors,
} from '../utils/address'
import {
    DELIVERY_AREA,
    OUTSIDE_DELIVERY_AREA_MESSAGE,
    deliveryAreaErrors,
} from '../utils/deliveryArea'
import { inputClass } from '../utils/form'
import LocationFields from './Address/LocationFields'
import { Field } from './FormField'
import Modal from './Modal'

type FormErrors = LocationErrors & { label?: string }

const toDraft = (address?: Address | null): LocationDraft =>
    address
        ? {
              ...parseAddress(address.address),
              zip: maskZip(address.zip),
              city: address.city,
              state: address.state,
              lat: address.lat,
              lng: address.lng,
          }
        : {
              ...EMPTY_LOCATION,
              city: DELIVERY_AREA.city,
              state: DELIVERY_AREA.state,
          }

interface AddressFormProps {
    // endereço em edição; sem ele, cadastra um novo
    address?: Address | null
    // sem endereços salvos: o novo vira o padrão de qualquer jeito
    isFirst?: boolean
    submitLabel?: string
    // aviso no topo (ex.: endereço antigo que precisa do ponto no mapa)
    notice?: string
    onClose: () => void
    onSaved: (change: AddressChange) => void
}

const AddressForm = ({
    address,
    isFirst = false,
    submitLabel,
    notice,
    onClose,
    onSaved,
}: AddressFormProps) => {
    const [label, setLabel] = useState(address?.label ?? '')
    const [isDefault, setIsDefault] = useState(address?.isDefault ?? false)
    const [draft, setDraft] = useState<LocationDraft>(() => toDraft(address))
    const [errors, setErrors] = useState<FormErrors>({})
    const [saving, setSaving] = useState(false)

    // o padrão só deixa de ser padrão quando outro é marcado
    const defaultLocked = isFirst || Boolean(address?.isDefault)

    const clearErrors = (keys: string[]) =>
        setErrors((prev) => {
            const next = { ...prev }
            for (const key of keys) delete next[key as keyof FormErrors]
            return next
        })

    const updateDraft = (changes: Partial<LocationDraft>) => {
        setDraft((prev) => ({ ...prev, ...changes }))
        // o aviso do campo some quando ele é corrigido
        clearErrors(
            Object.keys(changes).map((key) => (key === 'lng' ? 'lat' : key))
        )
    }

    const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const found: FormErrors = {
            ...deliveryAreaErrors(draft),
            ...validateLocation(draft),
        }
        if (!label.trim()) found.label = 'Dê um nome ao endereço.'
        setErrors(found)
        if (Object.keys(found).length > 0) {
            toast.error(
                found.lat && Object.keys(found).length === 1
                    ? found.lat
                    : 'Confira os campos marcados.'
            )
            return
        }

        const input: AddressInput = {
            label: label.trim(),
            address: composeAddress(draft),
            city: draft.city.trim(),
            state: draft.state,
            zip: draft.zip.replace(/\D/g, ''),
            isDefault: isDefault || defaultLocked,
            lat: draft.lat,
            lng: draft.lng,
        }
        setSaving(true)
        try {
            const change = address
                ? await updateAddress(address.id, input)
                : await createAddress(input)
            toast.success(address ? 'Endereço atualizado!' : 'Endereço salvo!')
            onSaved(change)
        } catch (error) {
            const details =
                error instanceof ApiError && error.code === 'VALIDATION_ERROR'
                    ? (error.details ?? {})
                    : {}
            const fieldErrors: FormErrors = locationErrorsFromApi(details)
            if (details.label) fieldErrors.label = details.label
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
                <p className="text-app-text-light text-sm">
                    {OUTSIDE_DELIVERY_AREA_MESSAGE}
                </p>
                {notice && (
                    <p
                        role="status"
                        className="bg-app-cream text-app-green rounded-xl px-4 py-3 text-sm"
                    >
                        {notice}
                    </p>
                )}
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
                            value={label}
                            onChange={(e) => {
                                setLabel(e.target.value)
                                clearErrors(['label'])
                            }}
                        />
                    )}
                </Field>

                <LocationFields
                    value={draft}
                    onChange={updateDraft}
                    errors={errors}
                />

                <label className="flex cursor-pointer items-center gap-2 has-[:disabled]:cursor-default">
                    <input
                        type="checkbox"
                        checked={isDefault || defaultLocked}
                        disabled={defaultLocked}
                        onChange={(e) => setIsDefault(e.target.checked)}
                    />
                    <span className="text-app-text text-sm">
                        Endereço padrão
                    </span>
                </label>
                {defaultLocked && (
                    <p className="text-app-text-light -mt-2 text-xs">
                        {isFirst
                            ? 'O primeiro endereço é o padrão.'
                            : 'Para trocar o padrão, marque outro endereço como padrão.'}
                    </p>
                )}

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

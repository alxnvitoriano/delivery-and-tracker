import { useState, type SubmitEvent } from 'react'
import toast from 'react-hot-toast'
import { Loader2Icon, StoreIcon } from 'lucide-react'
import type { StoreLocation } from '../../types'
import LocationFields from '../../components/Address/LocationFields'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import { useRemoteData } from '../../hooks/useRemoteData'
import { ApiError, errorMessage } from '../../services/api'
import { getStoreLocation, saveStoreLocation } from '../../services/geo'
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

const toDraft = (store: StoreLocation | null): LocationDraft =>
    store
        ? {
              ...parseAddress(store.address),
              zip: maskZip(store.zip),
              city: store.city,
              state: store.state,
              lat: store.lat,
              lng: store.lng,
          }
        : EMPTY_LOCATION

// o formulário só monta depois que o endereço atual chega
function StoreForm({
    store,
    onSaved,
}: {
    store: StoreLocation | null
    onSaved: (store: StoreLocation) => void
}) {
    const [draft, setDraft] = useState<LocationDraft>(() => toDraft(store))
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
            const saved = await saveStoreLocation({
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

    return (
        <form
            noValidate
            onSubmit={handleSubmit}
            className="border-app-border max-w-2xl space-y-4 rounded-2xl border bg-white p-6"
        >
            <LocationFields
                value={draft}
                onChange={update}
                errors={errors}
                showStore={false}
            />
            <button
                type="submit"
                disabled={saving}
                className="bg-app-green hover:bg-app-green-light flex-center w-full gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-colors disabled:cursor-wait disabled:opacity-70 sm:w-auto sm:px-8"
            >
                {saving && <Loader2Icon className="size-4 animate-spin" />}
                {saving ? 'Salvando...' : 'Salvar endereço da loja'}
            </button>
        </form>
    )
}

// Endereço fixo da loja: as rotas até os clientes partem daqui, e a busca de
// endereços procura primeiro em volta dele
export default function AdminStore() {
    const { data, error, reload, mutate } = useRemoteData(
        'admin-store-location',
        getStoreLocation
    )

    return (
        <div className="space-y-6">
            <div>
                <h1 className="flex items-center gap-2 text-xl font-semibold text-zinc-900">
                    <StoreIcon className="text-app-green size-5" />
                    Endereço da loja
                </h1>
                <p className="text-app-text-light max-w-2xl text-sm">
                    As rotas até a casa dos clientes saem daqui, e a busca de
                    ruas do cadastro de endereço procura primeiro perto da loja.
                    Marque no mapa a porta por onde o entregador sai.
                </p>
            </div>

            {error ? (
                <LoadError
                    title="Não foi possível carregar o endereço da loja"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : data === undefined ? (
                <Loading />
            ) : (
                <>
                    {data ? (
                        <p className="text-app-text text-sm">
                            Atual: {data.address}, {data.city} - {data.state} ·
                            CEP {formatZip(data.zip)}
                        </p>
                    ) : (
                        <p
                            role="status"
                            className="max-w-2xl rounded-xl bg-orange-50 px-4 py-3 text-sm text-orange-800"
                        >
                            A loja ainda não tem endereço: sem ele, o cliente
                            não vê a rota até a casa dele.
                        </p>
                    )}
                    <StoreForm
                        // salvar remonta o formulário com o endereço salvo
                        key={
                            data
                                ? `${data.lat},${data.lng},${data.address}`
                                : 'new'
                        }
                        store={data}
                        onSaved={(saved) => mutate(() => saved)}
                    />
                </>
            )}
        </div>
    )
}

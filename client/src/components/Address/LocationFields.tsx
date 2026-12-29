import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import {
    CrosshairIcon,
    Loader2Icon,
    MapPinIcon,
    MapPinCheckIcon,
    SearchIcon,
} from 'lucide-react'
import type { GeoPoint, PlaceSuggestion } from '../../types'
import { useRemoteData } from '../../hooks/useRemoteData'
import { ApiError } from '../../services/api'
import { getStoreLocation, lookupCep, searchPlaces } from '../../services/geo'
import {
    BRAZILIAN_STATES,
    maskZip,
    type LocationDraft,
    type LocationErrors,
} from '../../utils/address'
import {
    GEOLOCATION_SUPPORTED,
    MAX_ADDRESS_ACCURACY_METERS,
    geolocationErrorMessage,
    getCurrentPosition,
    toGeoPoint,
} from '../../utils/geolocation'
import { DELIVERY_AREA } from '../../utils/deliveryArea'
import { inputClass } from '../../utils/form'
import { Field } from '../FormField'
import PinMap from '../Map/PinMap'

// espera a pessoa parar de digitar antes de buscar a rua
const SEARCH_DELAY_MS = 450
const SEARCH_MIN_LENGTH = 3

type CepState =
    | { kind: 'idle' }
    | { kind: 'loading' }
    | { kind: 'city-wide'; city: string }
    | { kind: 'found' }
    | { kind: 'error'; message: string }

type PinSource = 'search' | 'gps' | 'map'

interface LocationFieldsProps {
    value: LocationDraft
    onChange: (changes: Partial<LocationDraft>) => void
    errors: LocationErrors
    // o formulário da própria loja não mostra a loja no mapa
    showStore?: boolean
}

const cepErrorMessage = (error: unknown) =>
    error instanceof ApiError && error.status === 404
        ? 'CEP não encontrado. Confira os números ou busque pelo nome da rua.'
        : 'Não deu para consultar o CEP agora. Preencha o endereço abaixo.'

// zipComplete: CEP já preenchido (edição ou vindo da busca), sem dica a dar
const cepHint = (cep: CepState, zipComplete: boolean) => {
    if (cep.kind === 'idle' && zipComplete) return undefined
    switch (cep.kind) {
        case 'loading':
            return 'Buscando o CEP...'
        case 'city-wide':
            return `CEP único de ${cep.city}: busque a rua abaixo.`
        case 'found':
            return 'Endereço do CEP preenchido. Confira o número.'
        case 'error':
            return cep.message
        default:
            return 'Digite o CEP para preencher a cidade.'
    }
}

const pinHint = (hasPin: boolean, source: PinSource | null) => {
    if (!hasPin)
        return 'Busque a rua e escolha uma sugestão, ou toque no mapa no ponto da entrega.'
    if (source === 'search')
        return 'O alfinete está na rua. Arraste até a porta, ou toque no mapa no lugar certo.'
    return 'Confira se o alfinete está na porta. Arraste para ajustar.'
}

// Endereço com busca: o CEP preenche cidade e estado (e a rua, quando o CEP é
// de uma rua só); a busca acha a rua perto da loja; o alfinete no mapa marca a
// porta, e é ele que guia o entregador.
export default function LocationFields({
    value,
    onChange,
    errors,
    showStore = true,
}: LocationFieldsProps) {
    const listId = useId()
    const { data: store } = useRemoteData('store-location', getStoreLocation)
    const storePoint: GeoPoint | null = store
        ? { lat: store.lat, lng: store.lng }
        : null

    const [cep, setCep] = useState<CepState>({ kind: 'idle' })
    const lastCep = useRef(value.zip.replace(/\D/g, ''))

    // a busca só roda enquanto a pessoa digita a rua (não ao abrir a edição)
    const [searchEnabled, setSearchEnabled] = useState(false)
    const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([])
    const [searching, setSearching] = useState(false)
    const [searchError, setSearchError] = useState<string | null>(null)
    const [activeIndex, setActiveIndex] = useState(-1)

    // aumenta quando o alfinete é posto por fora do mapa, para o mapa ir até ele
    const [focusVersion, setFocusVersion] = useState(0)
    const [pinSource, setPinSource] = useState<PinSource | null>(null)
    const [locating, setLocating] = useState(false)
    const [gpsError, setGpsError] = useState<string | null>(null)
    const hasPin = value.lat !== null && value.lng !== null

    const placePin = (point: GeoPoint, source: PinSource) => {
        onChange(point)
        setPinSource(source)
        setGpsError(null)
        if (source !== 'map') setFocusVersion((v) => v + 1)
    }

    // ---- CEP ----
    const changeZip = async (raw: string) => {
        const zip = maskZip(raw)
        onChange({ zip })
        const digits = zip.replace(/\D/g, '')
        if (digits.length !== 8) {
            lastCep.current = ''
            if (cep.kind !== 'idle') setCep({ kind: 'idle' })
            return
        }
        if (digits === lastCep.current) return
        lastCep.current = digits
        setCep({ kind: 'loading' })
        try {
            const info = await lookupCep(digits)
            if (lastCep.current !== digits) return
            onChange({
                city: info.city,
                state: info.state,
                ...(info.street ? { street: info.street } : {}),
                ...(info.district ? { district: info.district } : {}),
            })
            setCep(
                info.street
                    ? { kind: 'found' }
                    : { kind: 'city-wide', city: info.city }
            )
        } catch (error) {
            if (lastCep.current !== digits) return
            setCep({ kind: 'error', message: cepErrorMessage(error) })
        }
    }

    // ---- busca da rua ----
    const query = [
        [value.street.trim(), value.number.trim()].filter(Boolean).join(' '),
        value.city.trim(),
    ]
        .filter(Boolean)
        .join(', ')
    const streetLongEnough = value.street.trim().length >= SEARCH_MIN_LENGTH

    useEffect(() => {
        if (!searchEnabled || !streetLongEnough) return
        const controller = new AbortController()
        const timer = setTimeout(async () => {
            setSearching(true)
            try {
                const found = await searchPlaces(query, controller.signal)
                if (controller.signal.aborted) return
                setSuggestions(found)
                setActiveIndex(-1)
                setSearchError(
                    found.length === 0
                        ? 'Nenhuma rua com esse nome por aqui. Confira a escrita ou marque o ponto no mapa.'
                        : null
                )
            } catch (error) {
                if (controller.signal.aborted) return
                setSuggestions([])
                setSearchError(
                    error instanceof ApiError && error.status === 429
                        ? 'Muitas buscas seguidas. Espere um pouco e tente de novo.'
                        : 'A busca de ruas não respondeu. Preencha à mão e marque o ponto no mapa.'
                )
            } finally {
                if (!controller.signal.aborted) setSearching(false)
            }
        }, SEARCH_DELAY_MS)
        return () => {
            clearTimeout(timer)
            controller.abort()
        }
    }, [query, searchEnabled, streetLongEnough])

    const showList = searchEnabled && streetLongEnough && suggestions.length > 0

    const closeSearch = () => {
        setSearchEnabled(false)
        setSuggestions([])
        setSearchError(null)
        setSearching(false)
    }

    const pick = (suggestion: PlaceSuggestion) => {
        const zipComplete = value.zip.replace(/\D/g, '').length === 8
        onChange({
            street: suggestion.street,
            ...(suggestion.number && !value.number.trim()
                ? { number: suggestion.number }
                : {}),
            ...(suggestion.district ? { district: suggestion.district } : {}),
            city: suggestion.city,
            state: suggestion.state,
            ...(suggestion.zip && !zipComplete
                ? { zip: maskZip(suggestion.zip) }
                : {}),
        })
        placePin({ lat: suggestion.lat, lng: suggestion.lng }, 'search')
        closeSearch()
    }

    const handleStreetKey = (e: KeyboardEvent<HTMLInputElement>) => {
        if (!showList) return
        if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActiveIndex((i) => (i + 1) % suggestions.length)
        } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1))
        } else if (e.key === 'Enter' && activeIndex >= 0) {
            e.preventDefault()
            pick(suggestions[activeIndex]!)
        } else if (e.key === 'Escape') {
            closeSearch()
        }
    }

    // ---- GPS ----
    const locateWithGps = async () => {
        setLocating(true)
        setGpsError(null)
        try {
            const position = await getCurrentPosition()
            const accuracy = Math.round(position.coords.accuracy)
            if (accuracy > MAX_ADDRESS_ACCURACY_METERS) {
                setGpsError(
                    `A localização veio com erro de até ${accuracy.toLocaleString('pt-BR')} m (sem GPS, o navegador estima pela internet). Busque a rua acima ou toque no mapa na sua porta.`
                )
                return
            }
            placePin(toGeoPoint(position), 'gps')
        } catch (error) {
            setGpsError(
                error instanceof GeolocationPositionError
                    ? geolocationErrorMessage(error)
                    : 'Não foi possível descobrir sua localização agora.'
            )
        } finally {
            setLocating(false)
        }
    }

    const pinError = gpsError ?? errors.lat

    return (
        <div className="space-y-4">
            <Field
                label="CEP"
                error={errors.zip}
                hint={cepHint(cep, value.zip.replace(/\D/g, '').length === 8)}
            >
                {(props) => (
                    <div className="relative sm:w-1/2">
                        <input
                            {...props}
                            type="text"
                            inputMode="numeric"
                            autoComplete="postal-code"
                            placeholder="00000-000"
                            className={inputClass(errors.zip)}
                            value={value.zip}
                            onChange={(e) => changeZip(e.target.value)}
                        />
                        {cep.kind === 'loading' && (
                            <Loader2Icon className="text-app-text-light absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" />
                        )}
                    </div>
                )}
            </Field>

            {/* rua com busca */}
            <Field
                label="Rua"
                error={errors.street}
                hint={
                    searchError ?? (searching ? 'Buscando ruas...' : undefined)
                }
            >
                {(props) => (
                    <div className="relative">
                        <SearchIcon
                            aria-hidden="true"
                            className="text-app-text-light pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                        />
                        <input
                            {...props}
                            type="text"
                            role="combobox"
                            aria-autocomplete="list"
                            aria-expanded={showList}
                            aria-controls={listId}
                            aria-activedescendant={
                                showList && activeIndex >= 0
                                    ? `${listId}-${activeIndex}`
                                    : undefined
                            }
                            maxLength={120}
                            autoComplete="off"
                            placeholder="Comece a digitar o nome da rua"
                            className={`${inputClass(errors.street)} pl-9`}
                            value={value.street}
                            onChange={(e) => {
                                setSearchEnabled(true)
                                onChange({ street: e.target.value })
                            }}
                            onKeyDown={handleStreetKey}
                            // o clique na sugestão chega antes de fechar
                            onBlur={() => setTimeout(closeSearch, 150)}
                        />
                        {showList && (
                            <ul
                                id={listId}
                                role="listbox"
                                aria-label="Ruas encontradas"
                                className="border-app-border absolute z-[1000] mt-1 max-h-64 w-full overflow-auto rounded-xl border bg-white py-1 shadow-lg"
                            >
                                {suggestions.map((suggestion, i) => (
                                    <li
                                        key={`${suggestion.label}|${suggestion.lat}|${suggestion.lng}`}
                                        id={`${listId}-${i}`}
                                        role="option"
                                        aria-selected={i === activeIndex}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => pick(suggestion)}
                                        className={`flex cursor-pointer items-start gap-2 px-3 py-2 text-sm ${i === activeIndex ? 'bg-app-cream' : 'hover:bg-app-cream/60'}`}
                                    >
                                        <MapPinIcon
                                            aria-hidden="true"
                                            className="text-app-green mt-0.5 size-4 shrink-0"
                                        />
                                        <span className="text-app-text">
                                            {suggestion.label}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </Field>

            <div className="grid grid-cols-3 gap-3">
                <Field
                    label="Número"
                    error={errors.number}
                >
                    {(props) => (
                        <input
                            {...props}
                            type="text"
                            inputMode="numeric"
                            maxLength={10}
                            placeholder="s/n"
                            className={inputClass(errors.number)}
                            value={value.number}
                            onChange={(e) =>
                                onChange({ number: e.target.value })
                            }
                        />
                    )}
                </Field>
                <Field
                    label="Complemento"
                    error={errors.complement}
                    className="col-span-2"
                >
                    {(props) => (
                        <input
                            {...props}
                            type="text"
                            maxLength={60}
                            placeholder="Apto, bloco, referência"
                            className={inputClass(errors.complement)}
                            value={value.complement}
                            onChange={(e) =>
                                onChange({ complement: e.target.value })
                            }
                        />
                    )}
                </Field>
            </div>

            <Field
                label="Bairro"
                error={errors.district}
            >
                {(props) => (
                    <input
                        {...props}
                        type="text"
                        maxLength={60}
                        placeholder="Ex: Centro"
                        className={inputClass(errors.district)}
                        value={value.district}
                        onChange={(e) => onChange({ district: e.target.value })}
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
                            placeholder="Ex: Mucuri"
                            className={inputClass(errors.city)}
                            value={value.city}
                            onChange={(e) => onChange({ city: e.target.value })}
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
                            value={value.state}
                            onChange={(e) =>
                                onChange({ state: e.target.value })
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

            {/* alfinete */}
            <div
                className={`rounded-xl border p-3 ${errors.lat ? 'border-app-error' : 'border-app-border'}`}
            >
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                    <div>
                        <p className="text-app-green flex items-center gap-1.5 text-sm font-medium">
                            {hasPin && (
                                <MapPinCheckIcon
                                    aria-hidden="true"
                                    className="size-4 text-green-700"
                                />
                            )}
                            Ponto da entrega no mapa
                        </p>
                        <p
                            role="status"
                            className="text-app-text-light mt-0.5 text-xs"
                        >
                            {pinHint(hasPin, pinSource)}
                        </p>
                    </div>
                    {GEOLOCATION_SUPPORTED && (
                        <button
                            type="button"
                            onClick={locateWithGps}
                            disabled={locating}
                            className="border-app-border hover:bg-app-cream text-app-green flex shrink-0 items-center gap-1.5 rounded-xl border bg-white px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-wait disabled:opacity-60"
                        >
                            {locating ? (
                                <Loader2Icon className="size-3.5 animate-spin" />
                            ) : (
                                <CrosshairIcon className="size-3.5" />
                            )}
                            {locating ? 'Localizando...' : 'Estou aqui agora'}
                        </button>
                    )}
                </div>
                <PinMap
                    value={hasPin ? { lat: value.lat!, lng: value.lng! } : null}
                    onChange={(point) => placePin(point, 'map')}
                    fallback={storePoint ?? DELIVERY_AREA.center}
                    focusVersion={focusVersion}
                    store={showStore ? storePoint : null}
                />
                {pinError && (
                    <p
                        role="alert"
                        className="text-app-error mt-2 text-xs"
                    >
                        {pinError}
                    </p>
                )}
            </div>
        </div>
    )
}

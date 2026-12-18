import { useEffect, useEffectEvent, useMemo } from 'react'
import type { LeafletEventHandlerFnMap } from 'leaflet'
import { MapContainer, Marker, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { GeoPoint } from '../../types'
import { destinationIcon, storeIcon } from './icons'
import { KeepMapSized, OsmTiles } from './MapParts'

// centro do Brasil, quando não há nada melhor
const BRAZIL: GeoPoint = { lat: -14.24, lng: -51.93 }
const PIN_ZOOM = 17
const STORE_ZOOM = 14

const round = (value: number) => Math.round(value * 1e6) / 1e6

// toque no mapa: o alfinete vai para lá
function ClickToPlace({ onPick }: { onPick: (point: GeoPoint) => void }) {
    useMapEvents({
        click: (event) =>
            onPick({
                lat: round(event.latlng.lat),
                lng: round(event.latlng.lng),
            }),
    })
    return null
}

// leva o mapa até o ponto quando ele vem de fora (CEP, busca ou GPS): só
// quando version muda, não a cada arrasto do alfinete
function FlyTo({
    point,
    version,
}: {
    point: GeoPoint | null
    version: number
}) {
    const map = useMap()
    const fly = useEffectEvent(() => {
        if (!point) return
        // setView, e não flyTo: um salto grande (do Brasil até a rua) é direto, e
        // não fica parado no meio quando a aba está em segundo plano
        map.setView([point.lat, point.lng], Math.max(map.getZoom(), PIN_ZOOM))
    })
    useEffect(() => {
        if (version > 0) fly()
    }, [version])
    return null
}

// a loja pode chegar depois do mapa montar: sem alfinete, centra nela
function CenterOnFallback({ point }: { point: GeoPoint | null }) {
    const map = useMap()
    const lat = point?.lat
    const lng = point?.lng
    useEffect(() => {
        if (lat !== undefined && lng !== undefined)
            map.setView([lat, lng], STORE_ZOOM)
    }, [map, lat, lng])
    return null
}

interface PinMapProps {
    value: GeoPoint | null
    onChange: (point: GeoPoint) => void
    // centro inicial sem alfinete (a loja)
    fallback: GeoPoint | null
    // aumenta quando o ponto foi trocado por fora, para o mapa ir até ele
    focusVersion: number
    // mostra a loja no mapa (o formulário do cliente)
    store?: GeoPoint | null
    height?: number
}

// Mapa do formulário de endereço: o alfinete marca a porta. Arrasta-se o
// alfinete ou toca-se no mapa para movê-lo.
export default function PinMap({
    value,
    onChange,
    fallback,
    focusVersion,
    store,
    height = 260,
}: PinMapProps) {
    const start = value ?? fallback ?? BRAZIL
    const startZoom = value ? PIN_ZOOM : fallback ? STORE_ZOOM : 4

    const markerEvents = useMemo<LeafletEventHandlerFnMap>(
        () => ({
            dragend: (event) => {
                const { lat, lng } = event.target.getLatLng()
                onChange({ lat: round(lat), lng: round(lng) })
            },
        }),
        [onChange]
    )

    return (
        <div
            style={{ height }}
            className="overflow-hidden rounded-xl"
        >
            <MapContainer
                center={[start.lat, start.lng]}
                zoom={startZoom}
                style={{ height: '100%', width: '100%' }}
            >
                <OsmTiles />
                <KeepMapSized />
                <ClickToPlace onPick={onChange} />
                {!value && <CenterOnFallback point={fallback} />}
                <FlyTo
                    point={value}
                    version={focusVersion}
                />
                {store && (
                    <Marker
                        position={[store.lat, store.lng]}
                        icon={storeIcon}
                        interactive={false}
                    />
                )}
                {value && (
                    <Marker
                        position={[value.lat, value.lng]}
                        icon={destinationIcon}
                        draggable
                        autoPan
                        eventHandlers={markerEvents}
                        title="Arraste até a porta"
                    />
                )}
            </MapContainer>
        </div>
    )
}

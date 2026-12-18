import { MapContainer, Marker, Polyline, Popup } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { NavigationIcon, RouteIcon } from 'lucide-react'
import type { GeoPoint, Order, OrderRoute } from '../../types'
import { useRemoteData } from '../../hooks/useRemoteData'
import { getOrderRoute } from '../../services/geo'
import { formatDistance, formatDuration } from '../../utils/geolocation'
import { isFinalStatus } from '../../utils/orders'
import {
    destinationIcon,
    ROUTE_COLOR,
    storeIcon,
    truckIcon,
} from '../Map/icons'
import { FitPoints, KeepMapSized, OsmTiles } from '../Map/MapParts'

// A rota é pedida de novo quando o entregador sai do quadrado de ~100 m em que
// estava (3 casas decimais), e não a cada posição nova
const cell = (point: GeoPoint) =>
    `${Math.round(point.lat * 1000)},${Math.round(point.lng * 1000)}`

const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
    })

const tripText = (route: OrderRoute) =>
    `${formatDuration(route.durationSeconds)} · ${formatDistance(route.distanceMeters)}`

type Viewer = 'customer' | 'partner'

const headline = (
    order: Order,
    route: OrderRoute | null | undefined,
    viewer: Viewer
) => {
    const partner = order.partnerLocation
    const onTheWay = order.status === 'OUT_FOR_DELIVERY'
    if (viewer === 'partner') {
        if (!route) return null
        return route.from === 'partner'
            ? `Da sua posição até o cliente: ${tripText(route)}`
            : `Da loja até o cliente: ${tripText(route)}`
    }
    if (onTheWay && partner) {
        const eta =
            route?.from === 'partner' ? ` · chega em ${tripText(route)}` : ''
        return `Entregador a caminho${eta} · posição das ${formatTime(partner.updatedAt)}`
    }
    if (onTheWay) return 'Esperando a localização do entregador...'
    if (route) return `Rota da loja até você: ${tripText(route)} de viagem`
    return null
}

interface LiveMapProps {
    order: Order
    // o texto muda: o cliente acompanha; o entregador vê o caminho dele
    viewer?: Viewer
    height?: number
}

// Mapa da entrega: a rota da loja (ou do entregador, depois que ele sai) até o
// endereço, o entregador em tempo real e o destino marcado no endereço.
export default function LiveMap({
    order,
    viewer = 'customer',
    height = 280,
}: LiveMapProps) {
    const { lat, lng } = order.shippingAddress
    const destination: GeoPoint | null =
        lat !== null && lng !== null ? { lat, lng } : null
    const partner = order.partnerLocation
    const final = isFinalStatus(order.status)

    const routeKey =
        final || !destination || order.status === 'AWAITING_PAYMENT'
            ? null
            : `route|${order.id}|${order.status}|${partner ? cell(partner) : '-'}`
    const { data: route, lastData } = useRemoteData(routeKey, (signal) =>
        getOrderRoute(order.id, signal)
    )
    // enquanto a rota nova chega, a anterior continua no mapa
    const shownRoute = route ?? (routeKey ? lastData : undefined)

    const center = partner ?? destination
    const onTheWay = order.status === 'OUT_FOR_DELIVERY'
    if (final || (!center && !onTheWay)) return null

    const text = headline(order, shownRoute, viewer)
    const storeStart =
        shownRoute?.from === 'store' ? (shownRoute.path[0] ?? null) : null
    const framed: [number, number][] = [...(shownRoute?.path ?? [])]
    if (partner) framed.push([partner.lat, partner.lng])
    if (destination) framed.push([destination.lat, destination.lng])

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white">
            {text && (
                <div className="flex items-center gap-2 px-5 py-3 text-sm">
                    {onTheWay ? (
                        <NavigationIcon
                            aria-hidden="true"
                            className="text-app-green size-4 shrink-0"
                        />
                    ) : (
                        <RouteIcon
                            aria-hidden="true"
                            className="text-app-green size-4 shrink-0"
                        />
                    )}
                    <p
                        role="status"
                        className="text-app-text"
                    >
                        {text}
                    </p>
                </div>
            )}
            {center && (
                <div style={{ height }}>
                    <MapContainer
                        center={[center.lat, center.lng]}
                        zoom={15}
                        style={{ height: '100%', width: '100%' }}
                        zoomControl={false}
                    >
                        <OsmTiles />
                        <KeepMapSized />
                        <FitPoints points={framed} />
                        {shownRoute && (
                            <Polyline
                                positions={shownRoute.path}
                                pathOptions={{
                                    color: ROUTE_COLOR,
                                    weight: 5,
                                    opacity: 0.85,
                                }}
                            />
                        )}
                        {storeStart && (
                            <Marker
                                position={storeStart}
                                icon={storeIcon}
                            >
                                <Popup>Loja</Popup>
                            </Marker>
                        )}
                        {partner && (
                            <Marker
                                position={[partner.lat, partner.lng]}
                                icon={truckIcon}
                            >
                                <Popup>
                                    {viewer === 'partner'
                                        ? 'Você'
                                        : 'Entregador'}
                                </Popup>
                            </Marker>
                        )}
                        {destination && (
                            <Marker
                                position={[destination.lat, destination.lng]}
                                icon={destinationIcon}
                            >
                                <Popup>Endereço de entrega</Popup>
                            </Marker>
                        )}
                    </MapContainer>
                </div>
            )}
        </div>
    )
}

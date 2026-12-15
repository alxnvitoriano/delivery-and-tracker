import { useEffect } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { NavigationIcon } from 'lucide-react'
import { iconsForLeafpad } from '../../assets/assets'
import type { GeoPoint, Order } from '../../types'
import { isFinalStatus } from '../../utils/orders'

const truckIcon = new L.Icon({
    iconUrl: iconsForLeafpad.truck,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36],
})

const destinationIcon = new L.Icon({
    iconUrl: iconsForLeafpad.destination,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32],
})

// O Leaflet mede o mapa ao montar e quando a janela muda de tamanho. Se a caixa
// muda por outro motivo (página aberta em segundo plano, layout), o centro fica
// deslocado: mede de novo, mantendo o mesmo ponto no centro.
function KeepMapSized() {
    const map = useMap()
    useEffect(() => {
        const observer = new ResizeObserver(() => map.invalidateSize())
        observer.observe(map.getContainer())
        return () => observer.disconnect()
    }, [map])
    return null
}

// A cada posição nova (e quando o mapa muda de tamanho), enquadra o entregador
// e o destino, quando marcado; sem destino, só acompanha o entregador mantendo
// o zoom.
function FollowPartner({
    partner,
    destination,
}: {
    partner: GeoPoint
    destination: GeoPoint | null
}) {
    const map = useMap()
    const { lat, lng } = partner
    const destLat = destination?.lat
    const destLng = destination?.lng
    useEffect(() => {
        const frame = () => {
            if (destLat === undefined || destLng === undefined) {
                map.setView([lat, lng], map.getZoom())
            } else {
                map.fitBounds(
                    [
                        [lat, lng],
                        [destLat, destLng],
                    ],
                    { padding: [48, 48], maxZoom: 16 }
                )
            }
        }
        frame()
        map.on('resize', frame)
        return () => {
            map.off('resize', frame)
        }
    }, [map, lat, lng, destLat, destLng])
    return null
}

const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
    })

// Mapa da entrega: o entregador aparece enquanto o pedido está em rota (a
// posição vem da API); o destino, quando o endereço tem a localização marcada.
export default function LiveMap({ order }: { order: Order }) {
    const { lat, lng } = order.shippingAddress
    const destination: GeoPoint | null =
        lat !== null && lng !== null ? { lat, lng } : null
    const partner = order.partnerLocation
    const onTheWay = order.status === 'OUT_FOR_DELIVERY'
    const center = partner ?? destination

    if (isFinalStatus(order.status) || (!center && !onTheWay)) return null

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white">
            {onTheWay && (
                <div className="flex items-center gap-2 px-5 py-3 text-sm">
                    <NavigationIcon
                        aria-hidden="true"
                        className="text-app-green size-4 shrink-0"
                    />
                    <p
                        role="status"
                        className="text-app-text"
                    >
                        {partner
                            ? `Entregador a caminho · posição das ${formatTime(partner.updatedAt)}`
                            : 'Esperando a localização do entregador...'}
                    </p>
                </div>
            )}
            {center && (
                <div style={{ height: 280 }}>
                    <MapContainer
                        center={[center.lat, center.lng]}
                        zoom={15}
                        style={{ height: '100%', width: '100%' }}
                        zoomControl={false}
                    >
                        <TileLayer
                            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />
                        <KeepMapSized />
                        {partner && (
                            <>
                                <Marker
                                    position={[partner.lat, partner.lng]}
                                    icon={truckIcon}
                                >
                                    <Popup>Entregador</Popup>
                                </Marker>
                                <FollowPartner
                                    partner={partner}
                                    destination={destination}
                                />
                            </>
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

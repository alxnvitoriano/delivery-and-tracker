import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import { iconsForLeafpad } from '../../assets/assets'
import L from 'leaflet'
import { useEffect } from 'react'
import 'leaflet/dist/leaflet.css'
import type { Order } from '../../types'
import { isFinalStatus } from '../../utils/orders'

interface Point {
    lat: number
    lng: number
}

// recentraliza o mapa quando a posição do entregador muda
function MapUpdater({ center }: { center: [number, number] }) {
    const map = useMap()
    useEffect(() => {
        map.setView(center, map.getZoom())
    }, [center, map])
    return null
}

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

// Mapa da entrega. A posição do entregador ao vivo ainda não existe (liveLocation
// chega null), e o front não geocodifica endereços: sem coordenadas, não há mapa.
export default function LiveMap({
    order,
    liveLocation,
}: {
    order: Order
    liveLocation: Point | null
}) {
    const { lat, lng } = order.shippingAddress
    const destination: Point | null =
        lat !== null && lng !== null ? { lat, lng } : null
    const center = liveLocation ?? destination

    if (isFinalStatus(order.status) || !center) return null

    return (
        <div
            className="border-app-border overflow-hidden rounded-2xl border"
            style={{ height: 280 }}
        >
            <MapContainer
                center={[center.lat, center.lng]}
                zoom={15}
                style={{ height: '100%', width: '100%' }}
                zoomControl={false}
            >
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {liveLocation && (
                    <>
                        <Marker
                            position={[liveLocation.lat, liveLocation.lng]}
                            icon={truckIcon}
                        >
                            <Popup>Entregador</Popup>
                        </Marker>
                        <MapUpdater
                            center={[liveLocation.lat, liveLocation.lng]}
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
    )
}

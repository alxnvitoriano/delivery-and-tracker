import { useEffect } from 'react'
import { TileLayer, useMap } from 'react-leaflet'

// Peças comuns aos mapas do app (pedido, entregador e formulário de endereço)

export function OsmTiles() {
    return (
        <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
    )
}

// O Leaflet mede o mapa ao montar e quando a janela muda de tamanho. Se a caixa
// muda por outro motivo (modal abrindo, página em segundo plano, layout), o
// centro fica deslocado: mede de novo.
export function KeepMapSized() {
    const map = useMap()
    useEffect(() => {
        const observer = new ResizeObserver(() => map.invalidateSize())
        observer.observe(map.getContainer())
        return () => observer.disconnect()
    }, [map])
    return null
}

// Enquadra os pontos sempre que eles mudam (e quando o mapa muda de tamanho).
// Um ponto só: centra nele mantendo o zoom.
export function FitPoints({ points }: { points: [number, number][] }) {
    const map = useMap()
    // a chave evita reenquadrar quando só a referência do array mudou
    const key = points.map(([lat, lng]) => `${lat},${lng}`).join(';')
    useEffect(() => {
        const list = key
            .split(';')
            .filter(Boolean)
            .map((pair) => pair.split(',').map(Number) as [number, number])
        if (list.length === 0) return
        const frame = () => {
            if (list.length === 1) map.setView(list[0]!, map.getZoom())
            else map.fitBounds(list, { padding: [40, 40], maxZoom: 16 })
        }
        frame()
        map.on('resize', frame)
        return () => {
            map.off('resize', frame)
        }
    }, [map, key])
    return null
}

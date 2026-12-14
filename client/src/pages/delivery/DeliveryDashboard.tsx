import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { NavigationIcon, PackageIcon } from 'lucide-react'
import OtpModal from '../../components/Delivery/OtpModal'
import CancelModal from '../../components/Delivery/CancelModal'
import DeliveryOrderCard from '../../components/Delivery/DeliveryOrderCard'
import Loading from '../../components/Loading'
import type { Order } from '../../types'
import {
    cancelDelivery,
    completeDelivery,
    fetchDeliveryOrders,
    isFinished,
    updateDeliveryStatus,
    type DeliveryTab,
} from '../../services/delivery'

const TABS: { id: DeliveryTab; label: string }[] = [
    { id: 'active', label: 'Em andamento' },
    { id: 'completed', label: 'Concluídas' },
]

export default function DeliveryDashboard() {
    const [orders, setOrders] = useState<Order[]>([])
    const [tab, setTab] = useState<DeliveryTab>('active')
    // aba cujos pedidos já chegaram; enquanto for outra, a aba atual está carregando
    const [loadedTab, setLoadedTab] = useState<DeliveryTab | null>(null)
    const loading = loadedTab !== tab
    const [tracking, setTracking] = useState(false)
    const [submitting, setSubmitting] = useState(false)

    // OTP modal
    const [otpModal, setOtpModal] = useState<string | null>(null)
    const [otp, setOtp] = useState('')

    // Cancel modal
    const [cancelModal, setCancelModal] = useState<string | null>(null)
    const [cancelReason, setCancelReason] = useState('')

    useEffect(() => {
        let ignore = false
        fetchDeliveryOrders(tab).then((data) => {
            if (ignore) return
            setOrders(data)
            setLoadedTab(tab)
        })
        return () => {
            ignore = true
        }
    }, [tab])

    // Atualiza o pedido na lista; se ele terminou, sai da aba "Em andamento"
    const applyStatus = (orderId: string, status: string) => {
        setOrders((prev) =>
            prev
                .map((order) =>
                    order._id === orderId ? { ...order, status } : order
                )
                .filter(
                    (order) => tab === 'completed' || !isFinished(order.status)
                )
        )
    }

    const handleUpdateStatus = async (orderId: string, status: string) => {
        await updateDeliveryStatus(orderId, status)
        applyStatus(orderId, status)
        toast.success(`Pedido atualizado: ${status}`)
    }

    const handleComplete = async () => {
        if (!otpModal || otp.length !== 6) return
        setSubmitting(true)
        try {
            const result = await completeDelivery(otpModal, otp)
            applyStatus(otpModal, result.status)
            toast.success('Entrega confirmada!')
            setOtpModal(null)
            setOtp('')
        } catch {
            toast.error('Não foi possível confirmar a entrega')
        } finally {
            setSubmitting(false)
        }
    }

    const handleCancel = async () => {
        if (!cancelModal) return
        if (!cancelReason.trim()) {
            toast.error('Informe o motivo do cancelamento')
            return
        }
        setSubmitting(true)
        try {
            const result = await cancelDelivery(cancelModal, cancelReason)
            applyStatus(cancelModal, result.status)
            toast.success('Entrega cancelada')
            setCancelModal(null)
            setCancelReason('')
        } catch {
            toast.error('Não foi possível cancelar a entrega')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="space-y-6">
            {/* Tabs + Tracking toggle */}
            <div className="flex flex-wrap items-center gap-2">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        onClick={() => setTab(t.id)}
                        className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${tab === t.id ? 'bg-app-green text-white' : 'border-app-border hover:bg-app-cream border bg-white text-zinc-600'}`}
                    >
                        {t.label}
                    </button>
                ))}
                <div className="ml-auto">
                    <button
                        onClick={() => setTracking((prev) => !prev)}
                        aria-pressed={tracking}
                        className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${tracking ? 'bg-green-600 text-white' : 'border-app-border hover:bg-app-cream border bg-white text-zinc-600'}`}
                    >
                        <NavigationIcon
                            className={`h-3.5 w-3.5 ${tracking ? 'animate-pulse' : ''}`}
                        />
                        {tracking
                            ? 'Compartilhando localização'
                            : 'Compartilhar localização'}
                    </button>
                </div>
            </div>

            {/* Orders */}
            {loading ? (
                <Loading />
            ) : orders.length === 0 ? (
                <div className="border-app-border rounded-2xl border bg-white py-16 text-center">
                    <PackageIcon className="text-app-border mx-auto mb-3 size-12" />
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        {tab === 'active'
                            ? 'Nenhuma entrega em andamento'
                            : 'Nenhuma entrega concluída'}
                    </p>
                    <p className="text-sm text-zinc-500">
                        {tab === 'active'
                            ? 'Os novos pedidos atribuídos a você aparecem aqui'
                            : 'As entregas finalizadas aparecem aqui'}
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {orders.map((order) => (
                        <DeliveryOrderCard
                            key={order._id}
                            order={order}
                            tab={tab}
                            handleUpdateStatus={handleUpdateStatus}
                            setOtpModal={setOtpModal}
                            setCancelModal={setCancelModal}
                        />
                    ))}
                </div>
            )}

            {/* OTP Modal */}
            {otpModal && (
                <OtpModal
                    setOtpModal={setOtpModal}
                    otp={otp}
                    setOtp={setOtp}
                    handleComplete={handleComplete}
                    submitting={submitting}
                />
            )}
            {/* Cancel Modal */}
            {cancelModal && (
                <CancelModal
                    setCancelModal={setCancelModal}
                    cancelReason={cancelReason}
                    setCancelReason={setCancelReason}
                    handleCancel={handleCancel}
                    submitting={submitting}
                />
            )}
        </div>
    )
}

import { useEffect, useEffectEvent, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { PackageIcon } from 'lucide-react'
import type { Order, Paginated } from '../../types'
import DeliveryCodeModal from '../../components/Delivery/DeliveryCodeModal'
import DeliveryOrderCard from '../../components/Delivery/DeliveryOrderCard'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import Pagination from '../../components/Pagination'
import ReasonModal from '../../components/ReasonModal'
import { useAuth } from '../../context/useAuth'
import LocationSharingNotice from '../../components/Delivery/LocationSharingNotice'
import { useLocationSharing } from '../../hooks/useLocationSharing'
import { useRemoteData } from '../../hooks/useRemoteData'
import { ApiError, errorMessage } from '../../services/api'
import {
    deliverOrder,
    dispatchOrder,
    listDeliveries,
    packOrder,
    releaseOrder,
} from '../../services/orders'
import { setMyAvailability } from '../../services/users'
import { formatOrderId, isFinalStatus } from '../../utils/orders'

type Tab = 'active' | 'done'

const TABS: { id: Tab; label: string }[] = [
    { id: 'active', label: 'Em andamento' },
    { id: 'done', label: 'Concluídas' },
]

const PAGE_SIZE = 10
// pedidos novos atribuídos pela loja aparecem sozinhos
const REFRESH_MS = 30_000

type Dialog = { kind: 'deliver' | 'release'; order: Order } | null

// Tem pedido saindo para entrega? Só dá para saber com a lista "Em andamento"
// atual; em outra aba, ou com mais páginas, fica indefinido (undefined).
const hasOrderOnTheWay = (
    loaded: { tab: Tab; list: Paginated<Order> } | undefined
) => {
    if (loaded?.tab !== 'active') return undefined
    const { items, total } = loaded.list
    if (items.some((order) => order.status === 'OUT_FOR_DELIVERY')) return true
    return total > items.length ? undefined : false
}

export default function DeliveryDashboard() {
    const { user, updateUser } = useAuth()
    const [searchParams, setSearchParams] = useSearchParams()
    const tab: Tab = searchParams.get('tab') === 'done' ? 'done' : 'active'
    const page = Math.max(1, Number(searchParams.get('page')) || 1)

    // a aba vai junto do resultado para não mostrar a lista da outra aba
    const { data, error, reload, lastData, mutate } = useRemoteData(
        `deliveries|${tab}|${page}`,
        async (signal) => ({
            tab,
            list: await listDeliveries(
                { active: tab === 'active', page, limit: PAGE_SIZE },
                signal
            ),
        })
    )
    const shown = data ?? (lastData?.tab === tab ? lastData : undefined)

    // com pedido em rota, a posição vai para o mapa do cliente
    const sharing = useLocationSharing(hasOrderOnTheWay(data), reload)

    const [dialog, setDialog] = useState<Dialog>(null)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [savingAvailability, setSavingAvailability] = useState(false)
    const profile = user?.deliveryPartner
    const available = profile?.isAvailable ?? false

    const refresh = useEffectEvent(() => {
        if (document.visibilityState === 'visible' && !dialog && !busyId)
            reload()
    })
    useEffect(() => {
        if (tab !== 'active') return
        const timer = setInterval(refresh, REFRESH_MS)
        return () => clearInterval(timer)
    }, [tab])

    const changeTab = (next: Tab) =>
        setSearchParams(next === 'done' ? { tab: 'done' } : {})

    const goToPage = (next: number) => {
        const params = new URLSearchParams(searchParams)
        if (next > 1) params.set('page', String(next))
        else params.delete('page')
        setSearchParams(params)
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    // Atualiza o card; um pedido que terminou ou voltou para a loja sai de "Em andamento"
    const applyChange = (
        updated: Order,
        leaves = isFinalStatus(updated.status)
    ) =>
        mutate((prev) => {
            const { items, total } = prev.list
            const gone = prev.tab === 'active' && leaves
            return {
                ...prev,
                list: {
                    ...prev.list,
                    items: gone
                        ? items.filter((order) => order.id !== updated.id)
                        : items.map((order) =>
                              order.id === updated.id ? updated : order
                          ),
                    total: gone ? total - 1 : total,
                },
            }
        })

    // código errado (400) ou bloqueado (429) não mudam o pedido; o resto
    // (trocado de entregador, cancelado pela loja) pede a lista atual
    const reloadOnConflict = (err: unknown) => {
        if (err instanceof ApiError && err.status !== 400 && err.status !== 429)
            reload()
    }

    const handleStep = async (order: Order, step: 'pack' | 'dispatch') => {
        setBusyId(order.id)
        try {
            const updated =
                step === 'pack'
                    ? await packOrder(order.id)
                    : await dispatchOrder(order.id)
            applyChange(updated)
            toast.success(
                step === 'pack'
                    ? `Pedido ${formatOrderId(order.id)} embalado`
                    : 'Boa entrega! O cliente já vê que o pedido saiu.'
            )
        } catch (err) {
            toast.error(errorMessage(err))
            reloadOnConflict(err)
        } finally {
            setBusyId(null)
        }
    }

    const handleDeliver = async (order: Order, code: string) => {
        let updated: Order
        try {
            updated = await deliverOrder(order.id, code)
        } catch (err) {
            reloadOnConflict(err)
            throw err
        }
        applyChange(updated)
        setDialog(null)
        toast.success('Entrega concluída e pagamento registrado!')
    }

    const handleRelease = async (order: Order, reason: string) => {
        let updated: Order
        try {
            updated = await releaseOrder(order.id, reason)
        } catch (err) {
            reloadOnConflict(err)
            throw err
        }
        applyChange(updated, true)
        setDialog(null)
        toast.success(`Pedido ${formatOrderId(order.id)} devolvido à loja`)
    }

    const toggleAvailability = async () => {
        setSavingAvailability(true)
        try {
            const next = await setMyAvailability(!available)
            updateUser(next)
            toast.success(
                next.deliveryPartner?.isAvailable
                    ? 'Você está disponível para novas entregas'
                    : 'Você não vai receber novas entregas por enquanto'
            )
        } catch (err) {
            toast.error(errorMessage(err))
        } finally {
            setSavingAvailability(false)
        }
    }

    return (
        <div className="space-y-6">
            {/* Abas + disponibilidade */}
            <div className="flex flex-wrap items-center gap-2">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        aria-pressed={tab === t.id}
                        onClick={() => changeTab(t.id)}
                        className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${tab === t.id ? 'bg-app-green text-white' : 'border-app-border hover:bg-app-cream border bg-white text-zinc-600'}`}
                    >
                        {t.label}
                    </button>
                ))}
                {profile && (
                    <button
                        type="button"
                        role="switch"
                        aria-checked={available}
                        disabled={savingAvailability}
                        onClick={toggleAvailability}
                        title="A loja só passa pedidos para quem está disponível"
                        className={`ml-auto flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${available ? 'bg-green-600 text-white hover:bg-green-700' : 'border-app-border hover:bg-app-cream border bg-white text-zinc-600'}`}
                    >
                        <span
                            aria-hidden="true"
                            className={`size-2 rounded-full ${available ? 'animate-pulse bg-white' : 'bg-zinc-400'}`}
                        />
                        {available ? 'Disponível' : 'Indisponível'}
                    </button>
                )}
            </div>

            <LocationSharingNotice sharing={sharing} />

            {/* Pedidos */}
            {error ? (
                <LoadError
                    title="Não foi possível carregar suas entregas"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !shown ? (
                <Loading />
            ) : shown.list.items.length === 0 ? (
                <div className="border-app-border rounded-2xl border bg-white px-4 py-16 text-center">
                    <PackageIcon className="text-app-border mx-auto mb-3 size-12" />
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        {tab === 'active'
                            ? 'Nenhuma entrega em andamento'
                            : 'Nenhuma entrega concluída'}
                    </p>
                    <p className="text-sm text-zinc-500">
                        {tab === 'done'
                            ? 'As entregas finalizadas aparecem aqui.'
                            : available
                              ? 'Os pedidos que a loja passar para você aparecem aqui.'
                              : 'Fique disponível para a loja poder passar pedidos para você.'}
                    </p>
                </div>
            ) : (
                <>
                    <div
                        aria-busy={!data}
                        className={`space-y-4 transition-opacity ${data ? '' : 'opacity-60'}`}
                    >
                        {shown.list.items.map((order) => (
                            <DeliveryOrderCard
                                key={order.id}
                                order={order}
                                busy={busyId === order.id || !data}
                                onPack={(o) => handleStep(o, 'pack')}
                                onDispatch={(o) => handleStep(o, 'dispatch')}
                                onDeliver={(o) =>
                                    setDialog({ kind: 'deliver', order: o })
                                }
                                onRelease={(o) =>
                                    setDialog({ kind: 'release', order: o })
                                }
                            />
                        ))}
                    </div>
                    <Pagination
                        page={page}
                        totalPages={Math.ceil(shown.list.total / PAGE_SIZE)}
                        onChange={goToPage}
                    />
                </>
            )}

            {dialog?.kind === 'deliver' && (
                <DeliveryCodeModal
                    onConfirm={(code) => handleDeliver(dialog.order, code)}
                    onClose={() => setDialog(null)}
                />
            )}
            {dialog?.kind === 'release' && (
                <ReasonModal
                    title="Devolver pedido à loja"
                    description="A loja recebe o pedido de volta e escolhe outro entregador. Conte o motivo."
                    confirmLabel="Devolver à loja"
                    busyLabel="Devolvendo..."
                    onConfirm={(reason) => handleRelease(dialog.order, reason)}
                    onClose={() => setDialog(null)}
                />
            )}
        </div>
    )
}

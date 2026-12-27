import { useState } from 'react'
import toast from 'react-hot-toast'
import type { Order } from '../../types'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { assignOrder } from '../../services/orders'
import { listDeliveryPartners } from '../../services/users'
import { formatOrderId } from '../../utils/orders'
import LoadError from '../LoadError'
import Loading from '../Loading'
import Modal from '../Modal'
import { getVehicleLabel } from './vehicleOptions'

interface Props {
    order: Order
    onClose: () => void
    onAssigned: (order: Order) => void
}

// Escolha do entregador: só os aprovados, ativos e disponíveis podem receber o pedido
export default function AssignPartnerModal({
    order,
    onClose,
    onAssigned,
}: Props) {
    // só os entregadores da loja do pedido
    const { data, error, reload } = useRemoteData(
        `assign-partners:${order.store.id}`,
        (signal) => listDeliveryPartners(order.store.id, signal)
    )
    const [selectedId, setSelectedId] = useState('')
    const [saving, setSaving] = useState(false)
    const currentId = order.deliveryPartner?.id

    // disponíveis primeiro; contas desativadas e cadastros em análise não entram
    const partners = (data?.items ?? [])
        .filter(
            (user) =>
                user.isActive && user.deliveryPartner?.status === 'APPROVED'
        )
        .sort(
            (a, b) =>
                Number(b.deliveryPartner?.isAvailable) -
                Number(a.deliveryPartner?.isAvailable)
        )

    const handleAssign = async () => {
        setSaving(true)
        try {
            const updated = await assignOrder(order.id, selectedId)
            toast.success(
                `${updated.deliveryPartner?.name ?? 'Entregador'} atribuído ao pedido ${formatOrderId(order.id)}`
            )
            onAssigned(updated)
        } catch (err) {
            toast.error(errorMessage(err))
            // a disponibilidade pode ter mudado: mostra a lista atual
            reload()
            setSaving(false)
        }
    }

    return (
        <Modal
            title={currentId ? 'Trocar entregador' : 'Atribuir entregador'}
            onClose={saving ? () => undefined : onClose}
        >
            {error ? (
                <LoadError
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !data ? (
                <Loading />
            ) : partners.length === 0 ? (
                <p className="mb-4 text-sm text-zinc-500">
                    Nenhum entregador aprovado e ativo. Convide ou aprove um
                    entregador na página Entregadores.
                </p>
            ) : (
                <fieldset className="mb-5 max-h-72 space-y-2 overflow-y-auto">
                    <legend className="sr-only">Entregadores</legend>
                    {partners.map((partner) => {
                        const isCurrent = partner.id === currentId
                        const available =
                            partner.deliveryPartner?.isAvailable ?? false
                        const disabled = isCurrent || !available
                        return (
                            <label
                                key={partner.id}
                                className={`flex items-center gap-3 rounded-xl border p-3 transition-colors ${
                                    disabled
                                        ? 'border-app-border cursor-not-allowed opacity-60'
                                        : selectedId === partner.id
                                          ? 'border-app-green bg-app-green/5 cursor-pointer'
                                          : 'border-app-border hover:bg-app-cream cursor-pointer'
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="partner"
                                    value={partner.id}
                                    checked={selectedId === partner.id}
                                    disabled={disabled}
                                    onChange={() => setSelectedId(partner.id)}
                                    className="text-app-green"
                                />
                                <div className="flex-center bg-app-green size-8 shrink-0 rounded-full">
                                    <span className="text-xs font-semibold text-white">
                                        {partner.name.charAt(0)}
                                    </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium text-zinc-900">
                                        {partner.name}
                                    </p>
                                    <p className="text-xs text-zinc-500">
                                        {partner.deliveryPartner &&
                                            getVehicleLabel(
                                                partner.deliveryPartner
                                                    .vehicleType
                                            )}{' '}
                                        • {partner.phone}
                                    </p>
                                </div>
                                <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                        isCurrent
                                            ? 'bg-indigo-50 text-indigo-700'
                                            : available
                                              ? 'bg-green-50 text-green-700'
                                              : 'bg-zinc-100 text-zinc-500'
                                    }`}
                                >
                                    {isCurrent
                                        ? 'Atual'
                                        : available
                                          ? 'Disponível'
                                          : 'Indisponível'}
                                </span>
                            </label>
                        )
                    })}
                </fieldset>
            )}
            <div className="flex gap-2">
                <button
                    type="button"
                    onClick={onClose}
                    disabled={saving}
                    className="flex-1 rounded-xl bg-zinc-100 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-200 disabled:opacity-50"
                >
                    Cancelar
                </button>
                <button
                    type="button"
                    onClick={handleAssign}
                    disabled={!selectedId || saving}
                    className="bg-app-green hover:bg-app-green-light flex-1 rounded-xl py-2.5 text-sm font-medium text-white transition-colors disabled:opacity-50"
                >
                    {saving ? 'Atribuindo...' : 'Atribuir'}
                </button>
            </div>
        </Modal>
    )
}

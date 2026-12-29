import {
    CheckIcon,
    MapPinIcon,
    MapPinOffIcon,
    PencilIcon,
    TrashIcon,
} from 'lucide-react'
import type { Address } from '../types'
import { formatZip } from '../utils/address'
import {
    OUTSIDE_DELIVERY_AREA_MESSAGE,
    isDeliverable,
} from '../utils/deliveryArea'

interface AddressCardProps {
    address: Address
    // uma alteração deste endereço está em andamento na API
    busy: boolean
    onEdit: (address: Address) => void
    onDelete: (address: Address) => void
    onMakeDefault: (address: Address) => void
}

const AddressCard = ({
    address,
    busy,
    onEdit,
    onDelete,
    onMakeDefault,
}: AddressCardProps) => {
    const outside = !isDeliverable(address)
    return (
        <div
            aria-busy={busy}
            className={`flex max-w-3xl items-start justify-between gap-4 rounded-2xl bg-white p-6 transition-opacity ${busy ? 'opacity-60' : ''}`}
        >
            <div className="flex min-w-0 gap-4">
                <div className="bg-app-cream flex-center size-10 shrink-0 rounded-xl">
                    <MapPinIcon className="text-app-green size-5" />
                </div>
                <div className="min-w-0">
                    <div className="mb-1 flex items-center gap-2">
                        <p className="text-app-green text-sm font-semibold">
                            {address.label}
                        </p>
                        {address.isDefault && (
                            <span className="bg-app-green flex-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium text-white">
                                <CheckIcon className="size-2.5" />
                                Padrão
                            </span>
                        )}
                    </div>
                    <p className="text-app-text-light text-sm">
                        {address.address}
                        <br />
                        {address.city} - {address.state} · CEP{' '}
                        {formatZip(address.zip)}
                    </p>
                    {outside && (
                        <p className="mt-2 text-xs font-medium text-orange-700">
                            Fora da área de entrega.{' '}
                            {OUTSIDE_DELIVERY_AREA_MESSAGE}
                        </p>
                    )}
                    {address.lat === null && !outside && (
                        <button
                            type="button"
                            onClick={() => onEdit(address)}
                            disabled={busy}
                            className="mt-2 flex items-center gap-1 text-xs font-medium text-orange-700 hover:underline disabled:opacity-50"
                        >
                            <MapPinOffIcon className="size-3.5" />
                            Falta o ponto no mapa: marque para o entregador
                            achar a porta
                        </button>
                    )}
                    {!address.isDefault && (
                        <button
                            type="button"
                            onClick={() => onMakeDefault(address)}
                            disabled={busy}
                            className="text-app-orange hover:text-app-orange-dark mt-2 text-xs font-semibold disabled:opacity-50"
                        >
                            Tornar padrão
                        </button>
                    )}
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
                <button
                    type="button"
                    onClick={() => onEdit(address)}
                    disabled={busy}
                    aria-label={`Editar o endereço ${address.label}`}
                    title="Editar"
                    className="text-app-text-light hover:text-app-green hover:bg-app-cream rounded-lg p-2 transition-colors disabled:opacity-50"
                >
                    <PencilIcon className="size-4" />
                </button>
                <button
                    type="button"
                    onClick={() => onDelete(address)}
                    disabled={busy}
                    aria-label={`Excluir o endereço ${address.label}`}
                    title="Excluir"
                    className="text-app-text-light hover:text-app-error rounded-lg p-2 transition-colors hover:bg-red-50 disabled:opacity-50"
                >
                    <TrashIcon className="size-4" />
                </button>
            </div>
        </div>
    )
}

export default AddressCard

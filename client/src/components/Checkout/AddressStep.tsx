import { useState } from 'react'
import {
    ArrowRightIcon,
    CheckIcon,
    MapPinIcon,
    MapPinOffIcon,
    PlusIcon,
} from 'lucide-react'
import type { Address } from '../../types'
import { errorMessage } from '../../services/api'
import { MAX_ADDRESSES, type AddressChange } from '../../services/addresses'
import { formatZip } from '../../utils/address'
import {
    OUTSIDE_DELIVERY_AREA_MESSAGE,
    isDeliverable,
} from '../../utils/deliveryArea'
import AddressForm from '../AddressForm'
import LoadError from '../LoadError'
import Loading from '../Loading'

interface AddressStepProps {
    // undefined enquanto a lista carrega
    addresses: Address[] | undefined
    error: unknown
    onRetry: () => void
    selectedAddressId: string | null
    onSelect: (id: string) => void
    // endereço novo salvo: o checkout seleciona e segue para o pagamento
    onSaved: (change: AddressChange) => void
    onContinue: () => void
}

const AddressStep = ({
    addresses,
    error,
    onRetry,
    selectedAddressId,
    onSelect,
    onSaved,
    onContinue,
}: AddressStepProps) => {
    const [showForm, setShowForm] = useState(false)
    // endereço antigo, sem o ponto no mapa: confirmar antes de seguir
    const [confirming, setConfirming] = useState<Address | null>(null)
    const list = addresses ?? []
    const canAdd = addresses !== undefined && list.length < MAX_ADDRESSES

    const handleSaved = (change: AddressChange) => {
        setShowForm(false)
        setConfirming(null)
        onSaved(change)
    }

    const handleContinue = () => {
        const selected = list.find((addr) => addr.id === selectedAddressId)
        if (selected && (selected.lat === null || selected.lng === null))
            setConfirming(selected)
        else onContinue()
    }

    return (
        <>
            <section className="animate-fade-in rounded-2xl bg-white p-6">
                <div className="mb-5 flex items-start justify-between gap-4">
                    <div>
                        <h2 className="text-app-green text-lg font-semibold">
                            Endereço de entrega
                        </h2>
                        <p className="text-app-text-light text-sm">
                            {list.length > 0
                                ? 'Selecione onde você quer receber seu pedido.'
                                : 'Cadastre um endereço para receber seu pedido.'}
                        </p>
                    </div>
                    {list.length > 0 && canAdd && (
                        <button
                            type="button"
                            onClick={() => setShowForm(true)}
                            className="border-app-border text-app-green hover:bg-app-cream flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition-colors"
                        >
                            <PlusIcon className="size-4" />
                            Novo endereço
                        </button>
                    )}
                </div>

                {error ? (
                    <LoadError
                        title="Não foi possível carregar seus endereços"
                        message={errorMessage(error)}
                        onRetry={onRetry}
                    />
                ) : addresses === undefined ? (
                    <Loading />
                ) : list.length === 0 ? (
                    <div className="border-app-border rounded-xl border-2 border-dashed px-4 py-10 text-center">
                        <MapPinIcon className="text-app-border mx-auto mb-3 size-12" />
                        <h3 className="text-app-green mb-1 font-semibold">
                            Nenhum endereço cadastrado
                        </h3>
                        <p className="text-app-text-light mb-5 text-sm">
                            Adicione um endereço para continuar com o pedido.
                        </p>
                        <button
                            type="button"
                            onClick={() => setShowForm(true)}
                            className="bg-app-green hover:bg-app-green-light inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors"
                        >
                            <PlusIcon className="size-4" />
                            Adicionar endereço
                        </button>
                    </div>
                ) : (
                    <fieldset className="space-y-3">
                        <legend className="sr-only">Endereços salvos</legend>
                        {list.map((addr) => {
                            const isSelected = addr.id === selectedAddressId
                            const outside = !isDeliverable(addr)
                            return (
                                <label
                                    key={addr.id}
                                    className={`has-[:focus-visible]:ring-app-green/30 flex items-start gap-4 rounded-xl border-2 p-4 transition-colors has-[:focus-visible]:ring-2 ${
                                        outside
                                            ? 'border-app-border cursor-not-allowed'
                                            : isSelected
                                              ? 'border-app-green bg-app-cream/60 cursor-pointer'
                                              : 'border-app-border hover:border-app-green-lighter cursor-pointer'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="delivery-address"
                                        className="sr-only"
                                        checked={isSelected}
                                        disabled={outside}
                                        onChange={() => onSelect(addr.id)}
                                    />
                                    <span
                                        className={`flex-center mt-0.5 size-5 shrink-0 rounded-full border-2 ${
                                            isSelected
                                                ? 'border-app-green bg-app-green'
                                                : 'border-app-border'
                                        }`}
                                    >
                                        {isSelected && (
                                            <CheckIcon className="size-3 text-white" />
                                        )}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="mb-1 flex items-center gap-2">
                                            <p className="text-app-green text-sm font-semibold">
                                                {addr.label}
                                            </p>
                                            {addr.isDefault && (
                                                <span className="bg-app-green rounded-full px-2.5 py-0.5 text-[10px] font-medium text-white">
                                                    Padrão
                                                </span>
                                            )}
                                            {addr.lat === null && !outside && (
                                                <span className="flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-[10px] font-medium text-orange-700">
                                                    <MapPinOffIcon className="size-3" />
                                                    Falta o ponto no mapa
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-app-text-light text-sm">
                                            {addr.address}, {addr.city} -{' '}
                                            {addr.state}
                                            <br />
                                            CEP {formatZip(addr.zip)}
                                        </p>
                                        {outside && (
                                            <p className="mt-1 text-xs font-medium text-orange-700">
                                                Fora da área de entrega.{' '}
                                                {OUTSIDE_DELIVERY_AREA_MESSAGE}
                                            </p>
                                        )}
                                    </div>
                                </label>
                            )
                        })}
                    </fieldset>
                )}

                <div className="border-app-border mt-6 flex justify-end border-t pt-5">
                    <button
                        type="button"
                        onClick={handleContinue}
                        disabled={!selectedAddressId}
                        className="bg-app-orange hover:bg-app-orange-dark flex-center w-full gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    >
                        Continuar para pagamento
                        <ArrowRightIcon className="size-4" />
                    </button>
                </div>
            </section>

            {showForm && (
                <AddressForm
                    isFirst={list.length === 0}
                    submitLabel="Salvar e continuar para pagamento"
                    onClose={() => setShowForm(false)}
                    onSaved={handleSaved}
                />
            )}
            {confirming && (
                <AddressForm
                    address={confirming}
                    notice="Este endereço é de antes do mapa. Confira os dados e marque no mapa o ponto da entrega: é ele que leva o entregador até a sua porta."
                    submitLabel="Confirmar e continuar para pagamento"
                    onClose={() => setConfirming(null)}
                    onSaved={handleSaved}
                />
            )}
        </>
    )
}

export default AddressStep

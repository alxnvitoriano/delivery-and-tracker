import { useState } from 'react'
import toast from 'react-hot-toast'
import { MapPinIcon, PlusIcon } from 'lucide-react'
import type { Address } from '../types'
import AddressCard from '../components/AddressCard'
import AddressForm from '../components/AddressForm'
import LoadError from '../components/LoadError'
import Loading from '../components/Loading'
import { useRemoteData } from '../hooks/useRemoteData'
import { errorMessage } from '../services/api'
import {
    MAX_ADDRESSES,
    deleteAddress,
    listAddresses,
    updateAddress,
    type AddressChange,
} from '../services/addresses'

// formulário fechado, cadastrando (null) ou editando um endereço
type FormState = { open: false } | { open: true; address: Address | null }

const Addresses = () => {
    const { data, error, reload, mutate } = useRemoteData(
        'addresses',
        listAddresses
    )
    const [form, setForm] = useState<FormState>({ open: false })
    // endereço com uma alteração em andamento na API
    const [busyId, setBusyId] = useState<string | null>(null)

    const addresses = data ?? []
    const atLimit = addresses.length >= MAX_ADDRESSES

    // toda escrita devolve a lista inteira: trocar o padrão mexe nos outros
    const showList = (list: Address[]) => mutate(() => list)

    const handleSaved = (change: AddressChange) => {
        showList(change.addresses)
        setForm({ open: false })
    }

    const handleDelete = async (address: Address) => {
        if (!window.confirm(`Excluir o endereço "${address.label}"?`)) return
        setBusyId(address.id)
        try {
            showList(await deleteAddress(address.id))
            toast.success('Endereço excluído')
        } catch (err) {
            toast.error(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    const handleMakeDefault = async (address: Address) => {
        setBusyId(address.id)
        try {
            const change = await updateAddress(address.id, { isDefault: true })
            showList(change.addresses)
            toast.success(`"${address.label}" agora é o endereço padrão`)
        } catch (err) {
            toast.error(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    return (
        <div className="bg-app-cream min-h-screen">
            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                    <h1 className="text-app-green text-2xl font-semibold">
                        Meus endereços
                    </h1>
                    {data && (
                        <button
                            type="button"
                            onClick={() =>
                                setForm({ open: true, address: null })
                            }
                            disabled={atLimit}
                            title={
                                atLimit
                                    ? `Limite de ${MAX_ADDRESSES} endereços. Exclua um para adicionar outro.`
                                    : undefined
                            }
                            className="bg-app-green hover:bg-app-green-light flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <PlusIcon className="size-4" />
                            Adicionar endereço
                        </button>
                    )}
                </div>

                {error ? (
                    <LoadError
                        title="Não foi possível carregar seus endereços"
                        message={errorMessage(error)}
                        onRetry={reload}
                    />
                ) : !data ? (
                    <Loading />
                ) : addresses.length === 0 ? (
                    <div className="py-16 text-center">
                        <MapPinIcon className="text-app-border mx-auto mb-4 size-16" />
                        <h2 className="text-app-green mb-2 text-lg font-semibold">
                            Nenhum endereço salvo
                        </h2>
                        <p className="text-app-text-light text-sm">
                            Salve um endereço para finalizar os pedidos mais
                            rápido.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {addresses.map((address) => (
                            <AddressCard
                                key={address.id}
                                address={address}
                                busy={busyId === address.id}
                                onEdit={(addr) =>
                                    setForm({ open: true, address: addr })
                                }
                                onDelete={handleDelete}
                                onMakeDefault={handleMakeDefault}
                            />
                        ))}
                        {atLimit && (
                            <p className="text-app-text-light text-sm">
                                Você chegou ao limite de {MAX_ADDRESSES}{' '}
                                endereços. Exclua um para adicionar outro.
                            </p>
                        )}
                    </div>
                )}
            </div>

            {form.open && (
                <AddressForm
                    address={form.address}
                    isFirst={addresses.length === 0}
                    onClose={() => setForm({ open: false })}
                    onSaved={handleSaved}
                />
            )}
        </div>
    )
}

export default Addresses

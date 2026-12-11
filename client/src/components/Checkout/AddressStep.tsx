import { useState, type SubmitEvent } from 'react'
import toast from 'react-hot-toast'
import { ArrowRightIcon, CheckIcon, MapPinIcon, PlusIcon } from 'lucide-react'
import type { Address, AddressFormData } from '../../types'
import AddressForm from '../AdressForm'

const EMPTY_FORM: AddressFormData = {
    label: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    isDefault: false,
}

interface AddressStepProps {
    addresses: Address[]
    selectedAddressId: string | null
    onSelect: (id: string) => void
    onAddAddress: (data: AddressFormData) => void
    onContinue: () => void
}

const AddressStep = ({
    addresses,
    selectedAddressId,
    onSelect,
    onAddAddress,
    onContinue,
}: AddressStepProps) => {
    const [showForm, setShowForm] = useState(false)
    const [form, setForm] = useState<AddressFormData>(EMPTY_FORM)

    const closeForm = () => {
        setForm(EMPTY_FORM)
        setShowForm(false)
    }

    const handleSubmit = (e: SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const requiredFields = [
            form.label,
            form.address,
            form.city,
            form.state,
            form.zip,
        ]
        if (requiredFields.some((value) => !value.trim())) {
            toast.error('Preencha todos os campos do endereço')
            return
        }
        onAddAddress(form)
        closeForm()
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
                            {addresses.length > 0
                                ? 'Selecione onde você quer receber seu pedido.'
                                : 'Cadastre um endereço para receber seu pedido.'}
                        </p>
                    </div>
                    {addresses.length > 0 && (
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

                {addresses.length === 0 ? (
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
                        {addresses.map((addr) => {
                            const isSelected = addr._id === selectedAddressId
                            return (
                                <label
                                    key={addr._id}
                                    className={`has-[:focus-visible]:ring-app-green/30 flex cursor-pointer items-start gap-4 rounded-xl border-2 p-4 transition-colors has-[:focus-visible]:ring-2 ${
                                        isSelected
                                            ? 'border-app-green bg-app-cream/60'
                                            : 'border-app-border hover:border-app-green-lighter'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="delivery-address"
                                        className="sr-only"
                                        checked={isSelected}
                                        onChange={() => onSelect(addr._id)}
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
                                        </div>
                                        <p className="text-app-text-light text-sm">
                                            {addr.address.trim()},{' '}
                                            {addr.city.trim()} -{' '}
                                            {addr.state.trim()}
                                            <br />
                                            CEP {addr.zip}
                                        </p>
                                    </div>
                                </label>
                            )
                        })}
                    </fieldset>
                )}

                <div className="border-app-border mt-6 flex justify-end border-t pt-5">
                    <button
                        type="button"
                        onClick={onContinue}
                        disabled={!selectedAddressId}
                        className="bg-app-orange hover:bg-app-orange-dark flex-center w-full gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    >
                        Continuar para pagamento
                        <ArrowRightIcon className="size-4" />
                    </button>
                </div>
            </section>

            {/* fora da <section>: o transform da animação prenderia o modal fixed dentro dela */}
            {showForm && (
                <AddressForm
                    form={form}
                    setForm={setForm}
                    handleSubmit={handleSubmit}
                    resetForm={closeForm}
                    editingId={null}
                    submitLabel="Salvar e continuar para pagamento"
                />
            )}
        </>
    )
}

export default AddressStep

import { XIcon } from 'lucide-react'
import type { SubmitEvent } from 'react'
import type { AddressFormData } from '../types'

interface AddressFormProps {
    resetForm: () => void
    handleSubmit: (e: SubmitEvent<HTMLFormElement>) => void
    form: AddressFormData
    setForm: (form: AddressFormData) => void
    editingId: string | null
    submitLabel?: string
}

const AddressForm = ({
    resetForm,
    handleSubmit,
    form,
    setForm,
    editingId,
    submitLabel,
}: AddressFormProps) => {
    return (
        <>
            {/* overlay */}
            <div className="fixed inset-0 z-50 bg-black/40" />
            {/* form container */}
            <div
                onClick={resetForm}
                className="flex-center fixed inset-0 z-50 p-4"
            >
                <form
                    onClick={(e) => e.stopPropagation()}
                    onSubmit={handleSubmit}
                    className="animate-fade-in w-full max-w-lg rounded-2xl bg-white p-6"
                >
                    {/* form header */}
                    <div className="mb-5 flex items-center justify-between">
                        <h2 className="text-app-green text-lg font-semibold">
                            {editingId
                                ? 'Editar Endereço'
                                : 'Adicionar novo endereço'}
                        </h2>
                        <button
                            type="button"
                            onClick={resetForm}
                            className="hover:bg-app-cream rounded-lg p-2"
                        >
                            <XIcon className="size-5" />
                        </button>
                    </div>
                    {/* form input fields */}
                    <div className="space-y-4">
                        <div>
                            <label className="text-app-green mb-1.5 block text-sm font-medium">
                                Nome do endereço
                            </label>
                            <input
                                type="text"
                                placeholder="Casa, Trabalho, etc."
                                required
                                className="border-app-border focus:border-app-green w-full rounded-xl border px-4 py-2.5 text-sm outline-none"
                                value={form.label}
                                onChange={(e) =>
                                    setForm({ ...form, label: e.target.value })
                                }
                            />
                        </div>
                        <div>
                            <label className="text-app-green mb-1.5 block text-sm font-medium">
                                Rua
                            </label>
                            <input
                                type="text"
                                placeholder="Ex: Rua Florentino Peres"
                                required
                                className="border-app-border focus:border-app-green w-full rounded-xl border px-4 py-2.5 text-sm outline-none"
                                value={form.address}
                                onChange={(e) =>
                                    setForm({
                                        ...form,
                                        address: e.target.value,
                                    })
                                }
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-app-green mb-1.5 block text-sm font-medium">
                                    Cidade
                                </label>
                                <input
                                    type="text"
                                    placeholder="Ex: Belo Horizonte"
                                    required
                                    className="border-app-border focus:border-app-green w-full rounded-xl border px-4 py-2.5 text-sm outline-none"
                                    value={form.city}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            city: e.target.value,
                                        })
                                    }
                                />
                            </div>
                            <div>
                                <label className="text-app-green mb-1.5 block text-sm font-medium">
                                    Estado
                                </label>
                                <input
                                    type="text"
                                    placeholder="Ex: Minas Gerais"
                                    required
                                    className="border-app-border focus:border-app-green w-full rounded-xl border px-4 py-2.5 text-sm outline-none"
                                    value={form.state}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            state: e.target.value,
                                        })
                                    }
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-app-green mb-1.5 block text-sm font-medium">
                                    CEP
                                </label>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    placeholder="Ex: 30130-000"
                                    required
                                    className="border-app-border focus:border-app-green w-full rounded-xl border px-4 py-2.5 text-sm outline-none"
                                    value={form.zip}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            zip: e.target.value,
                                        })
                                    }
                                />
                            </div>
                            <div className="flex items-end pb-1">
                                <label className="flex cursor-pointer items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={form.isDefault}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                isDefault: e.target.checked,
                                            })
                                        }
                                    />
                                    <span className="text-app-text text-sm">
                                        Definir como padrão
                                    </span>
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* submit button */}
                    <button
                        type="submit"
                        className="bg-app-green hover:bg-app-green-light mt-6 w-full rounded-xl py-3 text-sm font-semibold text-white transition-colors active:scale-[0.98]"
                    >
                        {submitLabel ??
                            (editingId
                                ? 'Salvar alterações'
                                : 'Adicionar endereço')}
                    </button>
                </form>
            </div>
        </>
    )
}

export default AddressForm

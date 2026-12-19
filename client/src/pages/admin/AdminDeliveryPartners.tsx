import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { MailIcon, PhoneIcon, PlusIcon, TruckIcon } from 'lucide-react'
import type { User } from '../../types'
import Loading from '../../components/Loading'
import Modal from '../../components/Modal'
import {
    VEHICLE_OPTIONS,
    getVehicleLabel,
    type VehicleType,
} from '../../components/Admin/vehicleOptions'
import { usePanelStore } from '../../context/usePanelStore'
import { errorMessage } from '../../services/api'
import {
    createDeliveryPartner,
    listDeliveryPartners,
    setUserActive,
} from '../../services/users'

interface PartnerFormData {
    name: string
    email: string
    password: string
    phone: string
    vehicleType: VehicleType
}

const EMPTY_FORM: PartnerFormData = {
    name: '',
    email: '',
    password: '',
    phone: '',
    vehicleType: 'bike',
}

const inputClass =
    'w-full rounded-xl border border-app-border px-4 py-2.5 text-sm outline-none focus:border-app-green'
const labelClass = 'mb-1.5 block text-sm font-medium text-app-green'

export default function AdminDeliveryPartners() {
    const [partners, setPartners] = useState<User[]>([])
    const [loading, setLoading] = useState(true)
    // mensagem de quando a lista não pôde ser carregada
    const [loadError, setLoadError] = useState<string | null>(null)
    // muda para buscar a lista de novo depois de um erro
    const [reloadKey, setReloadKey] = useState(0)
    const [showForm, setShowForm] = useState(false)
    const [form, setForm] = useState<PartnerFormData>(EMPTY_FORM)
    const [saving, setSaving] = useState(false)
    // entregador cujo status está sendo trocado na API
    const [togglingId, setTogglingId] = useState<string | null>(null)

    const activeCount = partners.filter((p) => p.isActive).length
    const { storeId } = usePanelStore()

    // trocar de loja no painel recria a página (key no layout), então storeId
    // não muda durante a vida dela
    useEffect(() => {
        const controller = new AbortController()
        listDeliveryPartners(storeId, controller.signal)
            .then((page) => {
                setPartners(page.items)
                setLoadError(null)
            })
            .catch((error) => {
                if (!controller.signal.aborted) setLoadError(errorMessage(error))
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false)
            })
        return () => controller.abort()
    }, [reloadKey, storeId])

    const retry = () => {
        setLoading(true)
        setReloadKey((key) => key + 1)
    }

    const closeForm = () => {
        setShowForm(false)
        setForm(EMPTY_FORM)
    }

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        setSaving(true)
        try {
            const partner = await createDeliveryPartner({
                ...form,
                storeId,
                name: form.name.trim(),
                email: form.email.trim(),
                phone: form.phone.trim(),
            })
            setPartners((prev) => [partner, ...prev])
            closeForm()
            toast.success(`${partner.name} cadastrado!`)
        } catch (error) {
            toast.error(errorMessage(error))
        } finally {
            setSaving(false)
        }
    }

    const toggleActive = async (partner: User) => {
        setTogglingId(partner.id)
        try {
            const updated = await setUserActive(partner.id, !partner.isActive)
            setPartners((prev) =>
                prev.map((p) => (p.id === updated.id ? updated : p))
            )
            toast.success(
                `${updated.name} ${updated.isActive ? 'ativado' : 'desativado'}`
            )
        } catch (error) {
            toast.error(errorMessage(error))
        } finally {
            setTogglingId(null)
        }
    }

    if (loading) return <Loading />

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl font-semibold text-zinc-900">
                        Entregadores
                    </h1>
                    {!loadError && (
                        <p className="text-app-text-light text-sm">
                            {partners.length} cadastrados · {activeCount} ativos
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="bg-app-green hover:bg-app-green-light flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors"
                >
                    <PlusIcon className="size-4" /> Novo entregador
                </button>
            </div>

            {/* PARTNERS GRID */}
            {loadError ? (
                <div className="border-app-border rounded-2xl border bg-white py-16 text-center">
                    <TruckIcon className="text-app-border mx-auto mb-3 size-12" />
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        Não foi possível carregar os entregadores
                    </p>
                    <p className="mb-4 text-sm text-zinc-500">{loadError}</p>
                    <button
                        type="button"
                        onClick={retry}
                        className="bg-app-green hover:bg-app-green-light rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors"
                    >
                        Tentar novamente
                    </button>
                </div>
            ) : partners.length === 0 ? (
                <div className="border-app-border rounded-2xl border bg-white py-16 text-center">
                    <TruckIcon className="text-app-border mx-auto mb-3 size-12" />
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        Nenhum entregador cadastrado
                    </p>
                    <p className="text-sm text-zinc-500">
                        Cadastre o primeiro entregador para começar
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {partners.map((p) => (
                        <div
                            key={p.id}
                            className="border-app-border space-y-3 rounded-2xl border bg-white p-5"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                    <div className="flex-center bg-app-green size-10 shrink-0 rounded-full">
                                        <span className="text-sm font-semibold text-white">
                                            {p.name.charAt(0)}
                                        </span>
                                    </div>
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-zinc-900">
                                            {p.name}
                                        </p>
                                        <p className="text-xs text-zinc-500">
                                            {getVehicleLabel(
                                                p.deliveryPartner
                                                    ?.vehicleType ?? ''
                                            )}
                                        </p>
                                    </div>
                                </div>
                                <span
                                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${p.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}
                                >
                                    {p.isActive ? 'Ativo' : 'Inativo'}
                                </span>
                            </div>
                            <div className="space-y-1.5 text-sm text-zinc-600">
                                <p className="flex items-center gap-2 truncate">
                                    <MailIcon className="size-3.5 shrink-0 text-zinc-400" />{' '}
                                    {p.email}
                                </p>
                                <p className="flex items-center gap-2">
                                    <PhoneIcon className="size-3.5 shrink-0 text-zinc-400" />{' '}
                                    {p.phone}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => toggleActive(p)}
                                disabled={togglingId === p.id}
                                className={`w-full rounded-lg py-2 text-xs font-medium transition-colors disabled:opacity-60 ${p.isActive ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-green-50 text-green-600 hover:bg-green-100'}`}
                            >
                                {p.isActive ? 'Desativar' : 'Ativar'}
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {/* ADD PARTNER MODAL */}
            {showForm && (
                <Modal
                    title="Cadastrar entregador"
                    onClose={closeForm}
                    size="lg"
                >
                    <form onSubmit={handleSubmit}>
                        <div className="space-y-4">
                            <div>
                                <label
                                    htmlFor="partner-name"
                                    className={labelClass}
                                >
                                    Nome completo
                                </label>
                                <input
                                    id="partner-name"
                                    type="text"
                                    required
                                    autoComplete="name"
                                    value={form.name}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            name: e.target.value,
                                        })
                                    }
                                    className={inputClass}
                                />
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="partner-email"
                                        className={labelClass}
                                    >
                                        E-mail
                                    </label>
                                    <input
                                        id="partner-email"
                                        type="email"
                                        required
                                        autoComplete="email"
                                        value={form.email}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                email: e.target.value,
                                            })
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="partner-password"
                                        className={labelClass}
                                    >
                                        Senha{' '}
                                        <span className="font-normal text-zinc-400">
                                            (mín. 8, letras e números)
                                        </span>
                                    </label>
                                    <input
                                        id="partner-password"
                                        type="password"
                                        required
                                        minLength={8}
                                        autoComplete="new-password"
                                        value={form.password}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                password: e.target.value,
                                            })
                                        }
                                        className={inputClass}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="partner-phone"
                                        className={labelClass}
                                    >
                                        Telefone
                                    </label>
                                    <input
                                        id="partner-phone"
                                        type="tel"
                                        required
                                        autoComplete="tel"
                                        placeholder="(00) 00000-0000"
                                        value={form.phone}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                phone: e.target.value,
                                            })
                                        }
                                        className={inputClass}
                                    />
                                </div>
                                <div>
                                    <label
                                        htmlFor="partner-vehicle"
                                        className={labelClass}
                                    >
                                        Veículo
                                    </label>
                                    <select
                                        id="partner-vehicle"
                                        value={form.vehicleType}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                vehicleType: e.target
                                                    .value as VehicleType,
                                            })
                                        }
                                        className={`${inputClass} bg-white`}
                                    >
                                        {VEHICLE_OPTIONS.map((option) => (
                                            <option
                                                key={option.value}
                                                value={option.value}
                                            >
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                        <button
                            type="submit"
                            disabled={saving}
                            className="bg-app-green hover:bg-app-green-light mt-6 w-full rounded-xl py-3 font-semibold text-white transition-colors disabled:opacity-60"
                        >
                            {saving ? 'Cadastrando...' : 'Cadastrar entregador'}
                        </button>
                    </form>
                </Modal>
            )}
        </div>
    )
}

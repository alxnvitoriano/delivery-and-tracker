import { useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2Icon, MailIcon, PhoneIcon } from 'lucide-react'
import type { User } from '../../types'
import { errorMessage } from '../../services/api'
import { decideDeliveryPartner, setUserActive } from '../../services/users'
import PartnerDocuments from '../Delivery/PartnerDocuments'
import ReasonModal from '../ReasonModal'

const badgeOf = (partner: User) => {
    const status = partner.deliveryPartner?.status
    if (!partner.isActive)
        return { label: 'Inativo', style: 'bg-red-100 text-red-700' }
    if (status === 'PENDING')
        return { label: 'Em análise', style: 'bg-amber-100 text-amber-800' }
    if (status === 'REJECTED')
        return { label: 'Recusado', style: 'bg-red-100 text-red-700' }
    return { label: 'Ativo', style: 'bg-green-100 text-green-700' }
}

interface Props {
    partner: User
    onChanged: (partner: User) => void
}

// Um entregador no painel da loja: contato, documentos e as decisões possíveis
export default function PartnerCard({ partner, onChanged }: Props) {
    const [busy, setBusy] = useState(false)
    const [rejecting, setRejecting] = useState(false)
    const profile = partner.deliveryPartner
    if (!profile) return null
    const badge = badgeOf(partner)

    const run = async (
        action: () => Promise<User>,
        message: (updated: User) => string
    ) => {
        setBusy(true)
        try {
            const updated = await action()
            toast.success(message(updated))
            onChanged(updated)
        } catch (error) {
            toast.error(errorMessage(error))
        } finally {
            setBusy(false)
        }
    }

    const approve = () =>
        run(
            () => decideDeliveryPartner(partner.id, { status: 'APPROVED' }),
            (updated) =>
                `Cadastro de ${updated.name} aprovado! Para receber pedidos, basta ficar disponível no app.`
        )

    const toggleActive = () =>
        run(
            () => setUserActive(partner.id, !partner.isActive),
            (updated) =>
                `${updated.name} ${updated.isActive ? 'ativado' : 'desativado'}`
        )

    // um erro aqui aparece dentro do modal
    const reject = async (reason: string) => {
        const updated = await decideDeliveryPartner(partner.id, {
            status: 'REJECTED',
            reason,
        })
        toast.success(`Cadastro de ${updated.name} recusado.`)
        setRejecting(false)
        onChanged(updated)
    }

    return (
        <li className="border-app-border flex flex-col gap-4 rounded-2xl border bg-white p-5">
            <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex-center bg-app-green size-10 shrink-0 rounded-full">
                        <span className="text-sm font-semibold text-white">
                            {partner.name.charAt(0)}
                        </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-zinc-900">
                        {partner.name}
                    </p>
                </div>
                <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${badge.style}`}
                >
                    {badge.label}
                </span>
            </div>

            <div className="space-y-1.5 text-sm text-zinc-600">
                <p className="flex items-center gap-2">
                    <MailIcon className="size-3.5 shrink-0 text-zinc-400" />
                    <span className="truncate">{partner.email}</span>
                </p>
                <p className="flex items-center gap-2">
                    <PhoneIcon className="size-3.5 shrink-0 text-zinc-400" />
                    {partner.phone}
                </p>
            </div>

            <PartnerDocuments profile={profile} />

            {profile.status === 'REJECTED' && (
                <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                    <span className="font-medium">Motivo:</span>{' '}
                    {profile.statusReason}
                </p>
            )}

            <div className="mt-auto flex gap-2">
                {profile.status !== 'APPROVED' && partner.isActive && (
                    <button
                        type="button"
                        onClick={approve}
                        disabled={busy}
                        className="flex-center bg-app-green hover:bg-app-green-light flex-1 gap-1.5 rounded-lg py-2 text-xs font-medium text-white transition-colors disabled:opacity-60"
                    >
                        {busy && (
                            <Loader2Icon className="size-3.5 animate-spin" />
                        )}
                        Aprovar
                    </button>
                )}
                {profile.status === 'PENDING' && partner.isActive ? (
                    <button
                        type="button"
                        onClick={() => setRejecting(true)}
                        disabled={busy}
                        className="flex-1 rounded-lg bg-red-50 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-100 disabled:opacity-60"
                    >
                        Recusar
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={toggleActive}
                        disabled={busy}
                        className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors disabled:opacity-60 ${partner.isActive ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-green-50 text-green-700 hover:bg-green-100'}`}
                    >
                        {partner.isActive ? 'Desativar' : 'Ativar'}
                    </button>
                )}
            </div>

            {rejecting && (
                <ReasonModal
                    title={`Recusar ${partner.name}`}
                    description="O entregador recebe o motivo por e-mail e vê no app. Ele pode corrigir os dados e enviar de novo."
                    confirmLabel="Recusar cadastro"
                    busyLabel="Recusando..."
                    onConfirm={reject}
                    onClose={() => setRejecting(false)}
                />
            )}
        </li>
    )
}

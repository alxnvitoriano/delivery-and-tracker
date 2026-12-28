import { useEffect, useEffectEvent, useState } from 'react'
import toast from 'react-hot-toast'
import { CircleAlertIcon, ClockIcon } from 'lucide-react'
import type { DeliveryProfile, User } from '../../types'
import { useAuth } from '../../context/useAuth'
import { getMe } from '../../services/auth'
import PartnerDocuments from './PartnerDocuments'
import RegistrationModal from './RegistrationModal'

// a decisão da loja aparece sozinha, sem recarregar a página
const REFRESH_MS = 30_000

interface Props {
    user: User
    profile: DeliveryProfile
}

// O que o entregador vê no lugar das entregas enquanto a loja não aprova
export default function RegistrationStatus({ user, profile }: Props) {
    const { updateUser } = useAuth()
    const [editing, setEditing] = useState(false)
    const rejected = profile.status === 'REJECTED'

    const refresh = useEffectEvent(async () => {
        if (document.visibilityState !== 'visible' || editing) return
        // sem rede, tenta de novo na próxima volta
        const current = await getMe().catch(() => null)
        const status = current?.deliveryPartner?.status
        if (!current || status === profile.status) return
        if (status === 'APPROVED')
            toast.success('A loja aprovou o seu cadastro!')
        updateUser(current)
    })
    useEffect(() => {
        const check = () => void refresh()
        const timer = setInterval(check, REFRESH_MS)
        document.addEventListener('visibilitychange', check)
        return () => {
            clearInterval(timer)
            document.removeEventListener('visibilitychange', check)
        }
    }, [])

    const Icon = rejected ? CircleAlertIcon : ClockIcon
    return (
        <div className="border-app-border mx-auto max-w-xl space-y-5 rounded-2xl border bg-white p-6">
            <div className="text-center">
                <Icon
                    className={`mx-auto mb-3 size-12 ${rejected ? 'text-red-500' : 'text-amber-500'}`}
                />
                <h2 className="text-app-green text-lg font-semibold">
                    {rejected
                        ? 'A loja não aprovou o seu cadastro'
                        : 'Cadastro em análise'}
                </h2>
                <p className="mt-1 text-sm text-zinc-600">
                    {rejected
                        ? 'Corrija os dados e envie de novo, ou fale com a loja.'
                        : 'A loja vai conferir os seus dados e pode pedir para ver os documentos. Você recebe um e-mail com a resposta. Com a aprovação, é só ficar disponível aqui para receber pedidos.'}
                </p>
            </div>

            {rejected && profile.statusReason && (
                <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">
                    <span className="font-medium">Motivo:</span>{' '}
                    {profile.statusReason}
                </p>
            )}

            <div className="bg-app-cream rounded-xl px-4 py-3">
                <p className="mb-2 text-sm font-medium text-zinc-900">
                    {user.name} · {user.phone}
                </p>
                <PartnerDocuments profile={profile} />
            </div>

            <button
                type="button"
                onClick={() => setEditing(true)}
                className={`w-full rounded-xl py-3 text-sm font-semibold transition-colors ${rejected ? 'bg-app-green hover:bg-app-green-light text-white' : 'border-app-border hover:bg-app-cream border text-zinc-700'}`}
            >
                {rejected ? 'Corrigir e enviar de novo' : 'Corrigir os dados'}
            </button>

            {editing && (
                <RegistrationModal
                    user={user}
                    onClose={() => setEditing(false)}
                />
            )}
        </div>
    )
}

import { useState } from 'react'
import toast from 'react-hot-toast'
import type { User } from '../../types'
import { useAuth } from '../../context/useAuth'
import { errorMessage } from '../../services/api'
import { updateMyRegistration } from '../../services/users'
import { fieldErrorsFrom } from '../../utils/form'
import {
    PARTNER_FIELDS,
    partnerFormOf,
    toRegistration,
    type PartnerField,
} from '../../utils/partner'
import Modal from '../Modal'
import PartnerFields from './PartnerFields'

interface Props {
    user: User
    onClose: () => void
    // depois de salvar, antes de fechar
    onSaved?: () => void
}

// O entregador corrige, completa ou atualiza o próprio cadastro
export default function RegistrationModal({ user, onClose, onSaved }: Props) {
    const { updateUser } = useAuth()
    const [form, setForm] = useState(() => partnerFormOf(user))
    const [errors, setErrors] = useState<Partial<Record<PartnerField, string>>>(
        {}
    )
    const [busy, setBusy] = useState(false)
    // já conferido pela loja: mudar o veículo ou um documento pede nova conferência
    const checked =
        user.deliveryPartner?.status === 'APPROVED' &&
        user.deliveryPartner.cpf !== null

    const update = (field: PartnerField, value: string) => {
        setForm((current) => ({ ...current, [field]: value }))
        setErrors((current) => ({ ...current, [field]: undefined }))
    }

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        setBusy(true)
        try {
            const saved = await updateMyRegistration(toRegistration(form))
            toast.success(
                saved.deliveryPartner?.status === 'APPROVED'
                    ? 'Cadastro atualizado.'
                    : 'Cadastro enviado! A loja vai conferir os seus dados.'
            )
            updateUser(saved)
            onSaved?.()
            onClose()
        } catch (error) {
            const fieldErrors = fieldErrorsFrom(error, PARTNER_FIELDS)
            setErrors(fieldErrors)
            if (Object.keys(fieldErrors).length === 0)
                toast.error(errorMessage(error))
            setBusy(false)
        }
    }

    return (
        <Modal
            title="Meu cadastro de entregador"
            onClose={busy ? () => undefined : onClose}
            size="lg"
        >
            <form
                onSubmit={handleSubmit}
                noValidate
                className="space-y-4"
            >
                {checked && (
                    <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                        Se você mudar o veículo ou um documento, a loja confere
                        de novo. Até ela aprovar, você não recebe pedidos.
                    </p>
                )}
                <PartnerFields
                    form={form}
                    errors={errors}
                    onChange={update}
                />
                <button
                    type="submit"
                    disabled={busy}
                    className="bg-app-green hover:bg-app-green-light w-full rounded-xl py-3 font-semibold text-white transition-colors disabled:opacity-60"
                >
                    {busy ? 'Enviando...' : 'Enviar cadastro'}
                </button>
            </form>
        </Modal>
    )
}

import { useState, type ReactNode, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
    BikeIcon,
    DownloadIcon,
    KeyRoundIcon,
    Loader2Icon,
    ShieldCheckIcon,
    Trash2Icon,
    UserRoundIcon,
} from 'lucide-react'
import type { DeliveryProfile, User } from '../types'
import PartnerDocuments from '../components/Delivery/PartnerDocuments'
import RegistrationModal from '../components/Delivery/RegistrationModal'
import { Field, type FieldInputProps } from '../components/FormField'
import Modal from '../components/Modal'
import { useAuth } from '../context/useAuth'
import { ApiError, errorMessage } from '../services/api'
import { changePassword, deleteMyAccount, getMyData } from '../services/auth'
import { updateMyProfile } from '../services/users'
import {
    ROLE_LABELS,
    downloadJson,
    myDataFileName,
    passwordErrors,
    profileChange,
    type FieldErrors,
    type PasswordField,
    type ProfileField,
} from '../utils/account'
import { fieldErrorsFrom, inputClass } from '../utils/form'

// Minha conta: qualquer papel edita o nome e o telefone e troca a senha.
// O e-mail é o login e não muda por aqui.

const PROFILE_FIELDS = ['name', 'phone'] as const
const PASSWORD_FIELDS = ['currentPassword', 'newPassword'] as const

const isEmpty = (value: object) => Object.keys(value).length === 0

// tira o erro dos campos que acabaram de ser editados
const clearErrors = <K extends string>(
    errors: FieldErrors<K>,
    fields: K[]
): FieldErrors<K> => {
    const next = { ...errors }
    for (const field of fields) delete next[field]
    return next
}

const Section = ({
    icon,
    title,
    subtitle,
    children,
}: {
    icon: ReactNode
    title: string
    subtitle: string
    children: ReactNode
}) => (
    <section className="border-app-border rounded-2xl border bg-white p-5 sm:p-6">
        <div className="mb-5 flex items-start gap-3">
            <span className="bg-app-cream text-app-green flex size-10 shrink-0 items-center justify-center rounded-xl">
                {icon}
            </span>
            <div>
                <h2 className="text-app-green text-lg font-semibold">
                    {title}
                </h2>
                <p className="text-app-text-light text-sm">{subtitle}</p>
            </div>
        </div>
        {children}
    </section>
)

const SubmitButton = ({ busy, label }: { busy: boolean; label: string }) => (
    <div className="flex justify-end pt-1">
        <button
            type="submit"
            disabled={busy}
            className="bg-app-green hover:bg-app-green-light flex min-w-36 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50"
        >
            {busy ? (
                <Loader2Icon
                    className="size-4 animate-spin"
                    aria-label="Salvando"
                />
            ) : (
                label
            )}
        </button>
    </div>
)

function ProfileForm({ user }: { user: User }) {
    const { updateUser } = useAuth()
    const [form, setForm] = useState({ name: user.name, phone: user.phone })
    const [errors, setErrors] = useState<FieldErrors<ProfileField>>({})
    const [busy, setBusy] = useState(false)

    const update = (field: ProfileField, value: string) => {
        setForm((current) => ({ ...current, [field]: value }))
        setErrors((current) => clearErrors(current, [field]))
    }

    const handleSubmit = async (e: SubmitEvent) => {
        e.preventDefault()
        const { change, errors: found } = profileChange(user, form)
        setErrors(found)
        if (!isEmpty(found)) return
        if (isEmpty(change)) {
            toast('Nada mudou nos seus dados.')
            return
        }
        setBusy(true)
        try {
            const saved = await updateMyProfile(change)
            updateUser(saved)
            setForm({ name: saved.name, phone: saved.phone })
            toast.success('Dados atualizados')
        } catch (error) {
            const fieldErrors = fieldErrorsFrom(error, PROFILE_FIELDS)
            setErrors(fieldErrors)
            if (isEmpty(fieldErrors)) toast.error(errorMessage(error))
        } finally {
            setBusy(false)
        }
    }

    return (
        <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-4"
        >
            <Field
                label="E-mail"
                hint="É o seu login e não pode ser alterado."
            >
                {(props) => (
                    <input
                        {...props}
                        type="email"
                        readOnly
                        value={user.email}
                        className={`${inputClass()} bg-zinc-50 text-zinc-500`}
                    />
                )}
            </Field>
            <Field
                label="Nome"
                error={errors.name}
            >
                {(props) => (
                    <input
                        {...props}
                        type="text"
                        autoComplete="name"
                        maxLength={100}
                        value={form.name}
                        onChange={(e) => update('name', e.target.value)}
                        className={inputClass(errors.name)}
                    />
                )}
            </Field>
            <Field
                label="Telefone"
                error={errors.phone}
                hint={
                    user.role === 'CLIENTE'
                        ? 'O entregador usa para falar com você.'
                        : undefined
                }
            >
                {(props) => (
                    <input
                        {...props}
                        type="tel"
                        autoComplete="tel"
                        maxLength={20}
                        placeholder="(33) 99999-0000"
                        value={form.phone}
                        onChange={(e) => update('phone', e.target.value)}
                        className={inputClass(errors.phone)}
                    />
                )}
            </Field>
            <SubmitButton
                busy={busy}
                label="Salvar dados"
            />
        </form>
    )
}

const EMPTY_PASSWORDS: Record<PasswordField, string> = {
    currentPassword: '',
    newPassword: '',
    confirmation: '',
}

function PasswordForm() {
    const { updateUser } = useAuth()
    const [form, setForm] = useState(EMPTY_PASSWORDS)
    const [errors, setErrors] = useState<FieldErrors<PasswordField>>({})
    const [busy, setBusy] = useState(false)

    const update = (field: PasswordField, value: string) => {
        setForm((current) => ({ ...current, [field]: value }))
        setErrors((current) => clearErrors(current, [field]))
    }

    const handleSubmit = async (e: SubmitEvent) => {
        e.preventDefault()
        const found = passwordErrors(form)
        setErrors(found)
        if (!isEmpty(found)) return
        setBusy(true)
        try {
            const user = await changePassword(
                form.currentPassword,
                form.newPassword
            )
            updateUser(user)
            setForm(EMPTY_PASSWORDS)
            toast.success(
                'Senha alterada. Os outros aparelhos vão pedir login de novo.'
            )
        } catch (error) {
            const fieldErrors = fieldErrorsFrom(error, PASSWORD_FIELDS)
            setErrors(fieldErrors)
            if (isEmpty(fieldErrors)) toast.error(errorMessage(error))
        } finally {
            setBusy(false)
        }
    }

    // função de render para o Field (não é um componente)
    const passwordInput =
        (field: PasswordField, autoComplete: string) =>
        (props: FieldInputProps) => (
            <input
                {...props}
                type="password"
                autoComplete={autoComplete}
                maxLength={72}
                value={form[field]}
                onChange={(e) => update(field, e.target.value)}
                className={inputClass(errors[field])}
            />
        )

    return (
        <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-4"
        >
            <Field
                label="Senha atual"
                error={errors.currentPassword}
            >
                {passwordInput('currentPassword', 'current-password')}
            </Field>
            <Field
                label="Nova senha"
                error={errors.newPassword}
                hint="Mínimo de 8 caracteres, com letras e números."
            >
                {passwordInput('newPassword', 'new-password')}
            </Field>
            <Field
                label="Confirme a nova senha"
                error={errors.confirmation}
            >
                {passwordInput('confirmation', 'new-password')}
            </Field>
            <SubmitButton
                busy={busy}
                label="Trocar senha"
            />
        </form>
    )
}

// A rota fica num ProtectedRoute sem papel (App.tsx): só chega aqui logado
export default function Account() {
    const { user } = useAuth()
    const [registrationSaves, setRegistrationSaves] = useState(0)
    if (!user) return null

    return (
        <div className="bg-app-cream min-h-screen">
            <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
                <div className="mb-8 flex items-center gap-4">
                    <span
                        aria-hidden="true"
                        className="bg-app-green flex size-14 shrink-0 items-center justify-center rounded-full text-xl font-semibold text-white"
                    >
                        {user.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                        <h1 className="text-app-green text-2xl font-semibold">
                            Minha conta
                        </h1>
                        <p className="text-app-text-light truncate text-sm">
                            {ROLE_LABELS[user.role]} · {user.email}
                        </p>
                    </div>
                </div>

                <div className="space-y-6">
                    <Section
                        icon={<UserRoundIcon className="size-5" />}
                        title="Dados pessoais"
                        subtitle="Como você aparece para a loja e nas entregas."
                    >
                        {/* key: recomeça o formulário se outra conta entrar ou se
                            o entregador mudar nome e telefone pelo cadastro */}
                        <ProfileForm
                            key={`${user.id}|${registrationSaves}`}
                            user={user}
                        />
                    </Section>
                    {user.deliveryPartner && (
                        <Section
                            icon={<BikeIcon className="size-5" />}
                            title="Veículo e documentos"
                            subtitle="Só você, a loja e o MucuriFood veem estes dados."
                        >
                            <PartnerData
                                user={user}
                                profile={user.deliveryPartner}
                                onSaved={() =>
                                    setRegistrationSaves((n) => n + 1)
                                }
                            />
                        </Section>
                    )}
                    <Section
                        icon={<KeyRoundIcon className="size-5" />}
                        title="Trocar senha"
                        subtitle="Ao trocar, as sessões abertas em outros aparelhos são encerradas."
                    >
                        <PasswordForm />
                    </Section>
                    <Section
                        icon={<ShieldCheckIcon className="size-5" />}
                        title="Privacidade e dados"
                        subtitle="Os seus direitos pela LGPD."
                    >
                        <PrivacyActions user={user} />
                    </Section>
                </div>
            </div>
        </div>
    )
}

// Só do entregador: o que a loja conferiu, com o formulário para atualizar
function PartnerData({
    user,
    profile,
    onSaved,
}: {
    user: User
    profile: DeliveryProfile
    onSaved: () => void
}) {
    const [editing, setEditing] = useState(false)
    return (
        <div className="space-y-4">
            <PartnerDocuments profile={profile} />
            <button
                type="button"
                onClick={() => setEditing(true)}
                className="border-app-border text-app-green hover:bg-app-cream rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors"
            >
                Atualizar veículo e documentos
            </button>
            {editing && (
                <RegistrationModal
                    user={user}
                    onClose={() => setEditing(false)}
                    onSaved={onSaved}
                />
            )}
        </div>
    )
}

// Baixar a cópia dos dados (todos os papéis) e excluir a conta (só cliente:
// contas de loja e de entregador são excluídas pela plataforma).
function PrivacyActions({ user }: { user: User }) {
    const [downloading, setDownloading] = useState(false)
    const [deleting, setDeleting] = useState(false)

    const download = async () => {
        setDownloading(true)
        try {
            downloadJson(myDataFileName(), await getMyData())
            toast.success('Arquivo com os seus dados baixado.')
        } catch (error) {
            toast.error(errorMessage(error))
        } finally {
            setDownloading(false)
        }
    }

    return (
        <div className="space-y-4 text-sm">
            <p className="text-app-text-light">
                Veja como usamos os seus dados na{' '}
                <Link
                    to="/privacidade"
                    className="text-app-green underline"
                >
                    Política de Privacidade
                </Link>
                .
            </p>
            <div className="flex flex-wrap gap-3">
                <button
                    type="button"
                    onClick={download}
                    disabled={downloading}
                    className="border-app-border text-app-green hover:bg-app-cream flex items-center gap-2 rounded-xl border px-4 py-2.5 font-medium transition-colors disabled:opacity-50"
                >
                    {downloading ? (
                        <Loader2Icon className="size-4 animate-spin" />
                    ) : (
                        <DownloadIcon className="size-4" />
                    )}
                    Baixar meus dados
                </button>
                {user.role === 'CLIENTE' && (
                    <button
                        type="button"
                        onClick={() => setDeleting(true)}
                        className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 font-medium text-red-700 transition-colors hover:bg-red-100"
                    >
                        <Trash2Icon className="size-4" />
                        Excluir minha conta
                    </button>
                )}
            </div>
            {user.role !== 'CLIENTE' && (
                <p className="text-app-text-light text-xs">
                    Contas de loja, de entregador e de administrador são
                    excluídas pela plataforma: peça pelo contato da Política de
                    Privacidade.
                </p>
            )}
            {deleting && (
                <DeleteAccountModal onClose={() => setDeleting(false)} />
            )}
        </div>
    )
}

function DeleteAccountModal({ onClose }: { onClose: () => void }) {
    const { logout } = useAuth()
    const navigate = useNavigate()
    const [password, setPassword] = useState('')
    const [error, setError] = useState<string>()
    const [busy, setBusy] = useState(false)

    const handleSubmit = async (e: SubmitEvent) => {
        e.preventDefault()
        if (!password) {
            setError('Informe a sua senha.')
            return
        }
        setBusy(true)
        try {
            await deleteMyAccount(password)
        } catch (failure) {
            setError(
                failure instanceof ApiError && failure.details?.password
                    ? failure.details.password
                    : errorMessage(failure)
            )
            setBusy(false)
            return
        }
        // sai de /account antes de encerrar a sessão: se não, a rota protegida
        // manda para o login ao ver o usuário sumir
        navigate('/', { replace: true })
        window.scrollTo(0, 0)
        // a conta já não existe: encerra a sessão neste navegador
        await logout()
        toast.success('Sua conta foi excluída.')
    }

    return (
        <Modal
            title="Excluir minha conta"
            onClose={onClose}
        >
            <form
                onSubmit={handleSubmit}
                className="space-y-4 text-sm"
            >
                <ul className="list-disc space-y-1 pl-5 text-zinc-700">
                    <li>
                        Seu nome, e-mail, telefone e endereços são apagados na
                        hora.
                    </li>
                    <li>Os pedidos ficam para a loja, sem os seus dados.</li>
                    <li>
                        Os comentários das suas avaliações também são apagados;
                        as notas ficam, sem o seu nome.
                    </li>
                    <li>Não dá para desfazer.</li>
                </ul>
                <Field
                    label="Sua senha"
                    error={error}
                >
                    {(props) => (
                        <input
                            {...props}
                            type="password"
                            value={password}
                            onChange={(e) => {
                                setPassword(e.target.value)
                                setError(undefined)
                            }}
                            autoComplete="current-password"
                            className={inputClass(error)}
                        />
                    )}
                </Field>
                <div className="flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="border-app-border rounded-xl border px-4 py-2.5 font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        disabled={busy}
                        className="flex min-w-32 items-center justify-center rounded-xl bg-red-600 px-4 py-2.5 font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                    >
                        {busy ? (
                            <Loader2Icon className="size-4 animate-spin" />
                        ) : (
                            'Excluir conta'
                        )}
                    </button>
                </div>
            </form>
        </Modal>
    )
}

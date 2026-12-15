import { useState, type ReactNode, type SubmitEvent } from 'react'
import toast from 'react-hot-toast'
import { KeyRoundIcon, Loader2Icon, UserRoundIcon } from 'lucide-react'
import type { User } from '../types'
import { Field, type FieldInputProps } from '../components/FormField'
import { useAuth } from '../context/useAuth'
import { errorMessage } from '../services/api'
import { changePassword } from '../services/auth'
import { updateMyProfile } from '../services/users'
import {
    ROLE_LABELS,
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
                        {/* key: recomeça o formulário se outra conta entrar */}
                        <ProfileForm
                            key={user.id}
                            user={user}
                        />
                    </Section>
                    <Section
                        icon={<KeyRoundIcon className="size-5" />}
                        title="Trocar senha"
                        subtitle="Ao trocar, as sessões abertas em outros aparelhos são encerradas."
                    >
                        <PasswordForm />
                    </Section>
                </div>
            </div>
        </div>
    )
}

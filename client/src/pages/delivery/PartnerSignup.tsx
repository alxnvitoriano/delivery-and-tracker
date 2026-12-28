import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Loader2Icon, StoreIcon } from 'lucide-react'
import AuthCard from '../../components/AuthCard'
import PartnerFields from '../../components/Delivery/PartnerFields'
import { Field } from '../../components/FormField'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import TermsCheckbox, {
    TERMS_REQUIRED_MESSAGE,
} from '../../components/TermsCheckbox'
import { homePathFor, useAuth } from '../../context/useAuth'
import { useRemoteData } from '../../hooks/useRemoteData'
import { ApiError, errorMessage } from '../../services/api'
import { getPartnerInvite, listShowcaseStores } from '../../services/stores'
import { fieldErrorsFrom, inputClass } from '../../utils/form'
import {
    EMPTY_PARTNER_FORM,
    PARTNER_FIELDS,
    toRegistration,
} from '../../utils/partner'

const FIELDS = [...PARTNER_FIELDS, 'email', 'password', 'storeSlug'] as const
type SignupField = (typeof FIELDS)[number]

// convite de loja que saiu do ar: segue com a lista, em vez de travar o cadastro
const inviteOrNull = (slug: string, signal: AbortSignal) =>
    getPartnerInvite(slug, signal).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
    })

// Cadastro público do entregador (/cadastrar-entregador). Com ?loja=<link>, o
// convite que a loja manda, ela já vem escolhida. A conta nasce em análise.
export default function PartnerSignup() {
    const { user, status, registerPartner, logout } = useAuth()
    const [searchParams] = useSearchParams()
    const inviteSlug = searchParams.get('loja') ?? ''
    const { data, error, reload } = useRemoteData(
        `partner-signup:${inviteSlug}`,
        async (signal) => {
            const invited = inviteSlug
                ? await inviteOrNull(inviteSlug, signal)
                : null
            return {
                invited,
                stores: invited ? [] : await listShowcaseStores(signal),
            }
        }
    )

    const [form, setForm] = useState({
        ...EMPTY_PARTNER_FORM,
        email: '',
        password: '',
        storeSlug: '',
    })
    const [errors, setErrors] = useState<Partial<Record<SignupField, string>>>(
        {}
    )
    const [busy, setBusy] = useState(false)
    const [acceptTerms, setAcceptTerms] = useState(false)

    if (status === 'loading') return <Loading />
    if (user?.role === 'ENTREGADOR')
        return (
            <Navigate
                to="/delivery"
                replace
            />
        )

    if (user) {
        return (
            <AuthCard
                title="Seja entregador"
                subtitle={`Você está na conta ${user.email}`}
            >
                <div className="border-app-border space-y-4 rounded-2xl border bg-white p-6 text-center text-sm text-zinc-600">
                    <p>
                        O cadastro de entregador é uma conta separada, com outro
                        e-mail. Saia desta conta para se cadastrar.
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <button
                            type="button"
                            onClick={() => void logout()}
                            className="rounded-xl bg-green-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-900"
                        >
                            Sair e me cadastrar
                        </button>
                        <Link
                            to={homePathFor(user.role)}
                            className="border-app-border rounded-xl border px-4 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                        >
                            Voltar
                        </Link>
                    </div>
                </div>
            </AuthCard>
        )
    }

    const update = (field: SignupField, value: string) => {
        setForm((current) => ({ ...current, [field]: value }))
        setErrors((current) => ({ ...current, [field]: undefined }))
    }

    const invited = data?.invited ?? null

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        if (!acceptTerms) {
            toast.error(TERMS_REQUIRED_MESSAGE)
            return
        }
        setBusy(true)
        try {
            const partner = await registerPartner({
                ...toRegistration(form),
                email: form.email.trim(),
                password: form.password,
                storeSlug: invited?.slug ?? form.storeSlug,
                acceptTerms,
            })
            toast.success(
                `Cadastro enviado, ${partner.name}! A loja vai conferir os seus dados.`
            )
            // logado, a página troca para o app do entregador (Navigate acima)
        } catch (failure) {
            const fieldErrors = fieldErrorsFrom(failure, FIELDS)
            setErrors(fieldErrors)
            // o erro da loja do convite não tem campo onde aparecer
            const hidden = invited && fieldErrors.storeSlug
            if (hidden || Object.keys(fieldErrors).length === 0)
                toast.error(hidden || errorMessage(failure))
            setBusy(false)
        }
    }

    return (
        <AuthCard
            title="Seja entregador"
            subtitle={
                <>
                    Cadastre-se para entregar por uma loja do MucuriFood. Ela
                    confere os seus dados antes de passar pedidos. Já tem
                    cadastro?
                    <Link
                        to="/delivery/login"
                        className="ml-1 font-semibold text-orange-500 hover:text-orange-600"
                    >
                        Entrar
                    </Link>
                </>
            }
        >
            {error ? (
                <LoadError
                    title="Não foi possível carregar as lojas"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !data ? (
                <Loading />
            ) : (
                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="border-app-border space-y-5 rounded-2xl border bg-white p-6"
                >
                    {invited ? (
                        <div className="bg-app-cream flex items-center gap-3 rounded-xl px-4 py-3 text-sm">
                            <StoreIcon className="text-app-green size-5 shrink-0" />
                            <p className="min-w-0 flex-1">
                                Você vai entregar por{' '}
                                <strong>{invited.name}</strong>
                            </p>
                            <Link
                                to="/cadastrar-entregador"
                                className="shrink-0 text-xs font-medium text-zinc-600 underline"
                            >
                                Outra loja
                            </Link>
                        </div>
                    ) : (
                        <>
                            {inviteSlug && (
                                <p
                                    role="status"
                                    className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800"
                                >
                                    Este convite não vale mais. Escolha uma loja
                                    da lista.
                                </p>
                            )}
                            <Field
                                label="Loja"
                                error={errors.storeSlug}
                                hint="Para qual loja você quer entregar. Se puder, combine com ela antes."
                            >
                                {(props) => (
                                    <select
                                        {...props}
                                        required
                                        value={form.storeSlug}
                                        onChange={(e) =>
                                            update('storeSlug', e.target.value)
                                        }
                                        className={inputClass(errors.storeSlug)}
                                    >
                                        <option value="">
                                            Selecione uma loja
                                        </option>
                                        {data.stores.map((store) => (
                                            <option
                                                key={store.slug}
                                                value={store.slug}
                                            >
                                                {store.name}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </Field>
                        </>
                    )}

                    <fieldset className="border-app-border space-y-4 border-t pt-5">
                        <legend className="text-app-green mb-1 text-sm font-semibold">
                            Seus dados
                        </legend>
                        <PartnerFields
                            form={form}
                            errors={errors}
                            onChange={update}
                        />
                        <p className="text-app-text-light text-xs">
                            Só você, a loja e o MucuriFood veem o CPF, a CNH e a
                            placa. O cliente vê o seu nome, o telefone e o tipo
                            de veículo.
                        </p>
                    </fieldset>

                    <fieldset className="border-app-border space-y-4 border-t pt-5">
                        <legend className="text-app-green mb-1 text-sm font-semibold">
                            Seu acesso
                        </legend>
                        <Field
                            label="E-mail"
                            error={errors.email}
                            hint="É o seu login. A resposta da loja chega nele."
                        >
                            {(props) => (
                                <input
                                    {...props}
                                    type="email"
                                    required
                                    autoComplete="email"
                                    placeholder="voce@exemplo.com"
                                    value={form.email}
                                    onChange={(e) =>
                                        update('email', e.target.value)
                                    }
                                    className={inputClass(errors.email)}
                                />
                            )}
                        </Field>
                        <Field
                            label="Senha"
                            error={errors.password}
                            hint="Mínimo de 8 caracteres, com letras e números."
                        >
                            {(props) => (
                                <input
                                    {...props}
                                    type="password"
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                    value={form.password}
                                    onChange={(e) =>
                                        update('password', e.target.value)
                                    }
                                    className={inputClass(errors.password)}
                                />
                            )}
                        </Field>
                    </fieldset>

                    <TermsCheckbox
                        checked={acceptTerms}
                        onChange={setAcceptTerms}
                    />
                    <button
                        type="submit"
                        disabled={busy}
                        className="flex-center w-full rounded-xl bg-green-950 py-3 font-semibold text-white transition-colors hover:bg-green-900 disabled:opacity-50"
                    >
                        {busy ? (
                            <Loader2Icon className="animate-spin" />
                        ) : (
                            'Enviar cadastro'
                        )}
                    </button>
                </form>
            )}
        </AuthCard>
    )
}

import { useState, type InputHTMLAttributes } from 'react'
import { Link, Navigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Loader2Icon } from 'lucide-react'
import AuthCard from '../components/AuthCard'
import { Field, type FieldInputProps } from '../components/FormField'
import Loading from '../components/Loading'
import StoreCategorySelect from '../components/StoreCategorySelect'
import TermsCheckbox, {
    TERMS_REQUIRED_MESSAGE,
} from '../components/TermsCheckbox'
import { homePathFor, useAuth } from '../context/useAuth'
import { errorMessage } from '../services/api'
import { fieldErrorsFrom, inputClass } from '../utils/form'
import { PLATFORM_FEE, formatPrice } from '../utils/pricing'

const FIELDS = [
    'storeName',
    'storeCategory',
    'storePhone',
    'name',
    'email',
    'phone',
    'password',
] as const
type SignupField = (typeof FIELDS)[number]

const EMPTY: Record<SignupField, string> = {
    storeName: '',
    storeCategory: '',
    storePhone: '',
    name: '',
    email: '',
    phone: '',
    password: '',
}

// Inscrição pública de uma loja. Cria a loja (fechada, esperando a
// aprovação da plataforma) e o login do dono, que entra direto no painel para
// cadastrar o endereço, os produtos e os entregadores.
export default function StoreSignup() {
    const { user, status, registerStore, logout } = useAuth()
    const [form, setForm] = useState(EMPTY)
    const [errors, setErrors] = useState<Partial<Record<SignupField, string>>>(
        {}
    )
    const [busy, setBusy] = useState(false)
    const [acceptTerms, setAcceptTerms] = useState(false)

    if (status === 'loading') return <Loading />
    if (user?.role === 'LOJISTA')
        return (
            <Navigate
                to="/painel"
                replace
            />
        )

    if (user) {
        return (
            <AuthCard
                title="Tenha sua loja no MucuriFood"
                subtitle={`Você está na conta de ${user.name}.`}
            >
                <div className="border-app-border space-y-4 rounded-2xl border bg-white p-6 text-center">
                    <p className="text-sm text-zinc-700">
                        A loja ganha um login próprio, com outro e-mail. Saia
                        desta conta para fazer a inscrição.
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <button
                            type="button"
                            onClick={() => void logout()}
                            className="rounded-xl bg-green-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-900"
                        >
                            Sair e inscrever a loja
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

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault()
        // o navegador já cobra a caixa (required); aqui, por garantia
        if (!acceptTerms) {
            toast.error(TERMS_REQUIRED_MESSAGE)
            return
        }
        setBusy(true)
        try {
            const storePhone = form.storePhone.trim()
            const owner = await registerStore({
                storeName: form.storeName.trim(),
                storeCategory: form.storeCategory,
                storePhone: storePhone === '' ? undefined : storePhone,
                name: form.name.trim(),
                email: form.email.trim(),
                phone: form.phone.trim(),
                password: form.password,
                acceptTerms,
            })
            toast.success(
                `Inscrição recebida, ${owner.name}! Complete a loja enquanto a plataforma analisa.`
            )
            // logado, a página troca para o painel (Navigate acima)
        } catch (error) {
            const fieldErrors = fieldErrorsFrom(error, FIELDS)
            setErrors(fieldErrors)
            if (Object.keys(fieldErrors).length === 0)
                toast.error(errorMessage(error))
            setBusy(false)
        }
    }

    // o input de cada campo, com o rótulo e a mensagem que o Field liga
    const input =
        (field: SignupField, attrs: InputHTMLAttributes<HTMLInputElement>) =>
        (props: FieldInputProps) => (
            <input
                {...props}
                {...attrs}
                value={form[field]}
                onChange={(e) => update(field, e.target.value)}
                className={inputClass(errors[field])}
            />
        )

    return (
        <AuthCard
            title="Tenha sua loja no MucuriFood"
            subtitle={
                <>
                    Sem mensalidade e sem comissão: o cliente paga{' '}
                    {formatPrice(PLATFORM_FEE)} de taxa de serviço ao MucuriFood
                    em cada pedido. A loja entra na vitrine depois que a
                    plataforma aprovar. Já tem conta?
                    <Link
                        to="/login"
                        className="ml-1 font-semibold text-orange-500 hover:text-orange-600"
                    >
                        Entrar
                    </Link>
                </>
            }
        >
            <form
                onSubmit={handleSubmit}
                noValidate
                className="border-app-border space-y-5 rounded-2xl border bg-white p-6"
            >
                <fieldset className="space-y-4">
                    <legend className="text-app-green mb-1 text-sm font-semibold">
                        A loja
                    </legend>
                    <Field
                        label="Nome da loja"
                        error={errors.storeName}
                    >
                        {input('storeName', {
                            type: 'text',
                            required: true,
                            maxLength: 80,
                            autoComplete: 'organization',
                            placeholder: 'Lanchonete do Bairro',
                        })}
                    </Field>
                    <Field
                        label="Categoria"
                        error={errors.storeCategory}
                        hint="Onde os clientes encontram a loja e os produtos dela."
                    >
                        {(props) => (
                            <StoreCategorySelect
                                {...props}
                                value={form.storeCategory}
                                error={errors.storeCategory}
                                onChange={(value) =>
                                    update('storeCategory', value)
                                }
                            />
                        )}
                    </Field>
                    <Field
                        label="Telefone da loja (opcional)"
                        error={errors.storePhone}
                        hint="Aparece para os clientes falarem com a loja."
                    >
                        {input('storePhone', {
                            type: 'tel',
                            maxLength: 20,
                            placeholder: '(73) 3333-0000',
                        })}
                    </Field>
                </fieldset>
                <fieldset className="border-app-border space-y-4 border-t pt-5">
                    <legend className="text-app-green mb-1 text-sm font-semibold">
                        Quem cuida da loja
                    </legend>
                    <Field
                        label="Seu nome"
                        error={errors.name}
                    >
                        {input('name', {
                            type: 'text',
                            required: true,
                            maxLength: 100,
                            autoComplete: 'name',
                        })}
                    </Field>
                    <Field
                        label="Seu telefone"
                        error={errors.phone}
                        hint="A plataforma usa para falar com você sobre a inscrição."
                    >
                        {input('phone', {
                            type: 'tel',
                            required: true,
                            maxLength: 20,
                            autoComplete: 'tel',
                            placeholder: '(73) 99999-0000',
                        })}
                    </Field>
                    <Field
                        label="E-mail"
                        error={errors.email}
                        hint="É o login do painel da loja."
                    >
                        {input('email', {
                            type: 'email',
                            required: true,
                            autoComplete: 'email',
                            placeholder: 'loja@exemplo.com',
                        })}
                    </Field>
                    <Field
                        label="Senha"
                        error={errors.password}
                        hint="Mínimo de 8 caracteres, com letras e números."
                    >
                        {input('password', {
                            type: 'password',
                            required: true,
                            minLength: 8,
                            autoComplete: 'new-password',
                        })}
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
                        'Inscrever a loja'
                    )}
                </button>
            </form>
        </AuthCard>
    )
}

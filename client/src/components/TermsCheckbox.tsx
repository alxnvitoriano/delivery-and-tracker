import { Link } from 'react-router-dom'

export const TERMS_REQUIRED_MESSAGE =
    'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.'

interface TermsCheckboxProps {
    checked: boolean
    onChange: (checked: boolean) => void
}

// O aceite dos Termos de Uso e da Política de Privacidade nos cadastros públicos
// (cliente, loja e entregador). Obrigatório: o navegador não envia o formulário
// sem ele, e a API recusa o cadastro sem acceptTerms. Os links abrem em outra aba
// para o formulário não se perder.
export default function TermsCheckbox({
    checked,
    onChange,
}: TermsCheckboxProps) {
    return (
        <label className="flex items-start gap-2.5 text-sm text-zinc-700">
            <input
                type="checkbox"
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
                required
                className="accent-app-green mt-0.5 size-4 shrink-0"
            />
            <span>
                Li e aceito os{' '}
                <Link
                    to="/termos"
                    target="_blank"
                    className="text-app-green font-medium underline"
                >
                    Termos de Uso
                </Link>{' '}
                e a{' '}
                <Link
                    to="/privacidade"
                    target="_blank"
                    className="text-app-green font-medium underline"
                >
                    Política de Privacidade
                </Link>
                .
            </span>
        </label>
    )
}

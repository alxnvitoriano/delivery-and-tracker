import { useId, type ReactNode } from 'react'

// Campo de formulário com rótulo e mensagem de erro ligada ao input
// (aria-describedby), usado nos formulários de endereço e de conta.
// O estilo do input e os erros da API ficam em utils/form.ts.

// o que o Field passa para o input: id do rótulo e ligação com a mensagem
export interface FieldInputProps {
    id: string
    'aria-invalid': boolean
    'aria-describedby'?: string
}

interface FieldProps {
    label: string
    error?: string
    hint?: string
    className?: string
    children: (props: FieldInputProps) => ReactNode
}

export const Field = ({
    label,
    error,
    hint,
    className,
    children,
}: FieldProps) => {
    const id = useId()
    // o erro substitui a dica: os dois no mesmo lugar, um de cada vez
    const note = error ?? hint
    return (
        <div className={className}>
            <label
                htmlFor={id}
                className="text-app-green mb-1.5 block text-sm font-medium"
            >
                {label}
            </label>
            {children({
                id,
                'aria-invalid': Boolean(error),
                'aria-describedby': note ? `${id}-note` : undefined,
            })}
            {note && (
                <p
                    id={`${id}-note`}
                    className={`mt-1 text-xs ${error ? 'text-app-error' : 'text-app-text-light'}`}
                >
                    {note}
                </p>
            )}
        </div>
    )
}

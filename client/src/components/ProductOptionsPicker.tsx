import type { OptionGroup } from '../types'
import { formatPrice } from '../utils/pricing'
import {
    choiceRule,
    optionGroupElementId,
    toggleOption,
} from '../utils/productOptions'

interface Props {
    groups: OptionGroup[]
    // ids das opções escolhidas, de todos os grupos
    selected: string[]
    onChange: (optionIds: string[]) => void
    // o grupo em que falta escolher, depois de tentar pôr no carrinho
    problem: { groupId: string; message: string } | null
    disabled?: boolean
}

// Escolha dos adicionais na página do produto. Um grupo de escolha única é uma
// lista de opções exclusivas; os outros, de caixas de marcar até o máximo.
export default function ProductOptionsPicker({
    groups,
    selected,
    onChange,
    problem,
    disabled = false,
}: Props) {
    return (
        <div className="mb-6 space-y-4">
            {groups.map((group) => {
                const message =
                    problem?.groupId === group.id ? problem.message : null
                return (
                    <OptionGroupField
                        key={group.id}
                        group={group}
                        selected={selected}
                        onChange={onChange}
                        message={message}
                        disabled={disabled}
                    />
                )
            })}
        </div>
    )
}

interface OptionGroupFieldProps {
    group: OptionGroup
    selected: string[]
    onChange: (optionIds: string[]) => void
    message: string | null
    disabled: boolean
}

function OptionGroupField({
    group,
    selected,
    onChange,
    message,
    disabled,
}: OptionGroupFieldProps) {
    const elementId = optionGroupElementId(group.id)
    const single = group.minChoices === 1 && group.maxChoices === 1
    const count = group.options.filter((option) =>
        selected.includes(option.id)
    ).length
    // no limite: para trocar, o cliente desmarca uma antes
    const full = group.maxChoices > 1 && count >= group.maxChoices

    return (
        // tabIndex: recebe o foco (e aparece na tela) quando falta escolher
        <fieldset
            id={elementId}
            tabIndex={-1}
            aria-describedby={message ? `${elementId}-error` : undefined}
            className={`rounded-xl border bg-white p-4 outline-none ${message ? 'border-app-error' : 'border-app-border'}`}
        >
            <legend className="sr-only">
                {group.name}, {choiceRule(group)}
            </legend>
            <div
                aria-hidden
                className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3"
            >
                <span className="text-app-green font-semibold">
                    {group.name}
                </span>
                <span className="text-app-text-light text-xs">
                    {choiceRule(group)}
                </span>
            </div>
            {message && (
                <p
                    id={`${elementId}-error`}
                    role="alert"
                    className="text-app-error mb-2 text-sm font-medium"
                >
                    {message}
                </p>
            )}
            <ul>
                {group.options.map((option) => {
                    const checked = selected.includes(option.id)
                    const blocked =
                        disabled || !option.isAvailable || (full && !checked)
                    return (
                        <li key={option.id}>
                            <label
                                className={`flex items-center gap-3 py-2 text-sm ${blocked ? 'cursor-not-allowed text-zinc-400' : 'text-app-text cursor-pointer'}`}
                            >
                                <input
                                    type={single ? 'radio' : 'checkbox'}
                                    name={elementId}
                                    checked={checked}
                                    disabled={blocked}
                                    onChange={() =>
                                        onChange(
                                            toggleOption(
                                                group,
                                                selected,
                                                option
                                            )
                                        )
                                    }
                                    className="accent-app-green size-4 shrink-0"
                                />
                                <span className="min-w-0 flex-1 break-words">
                                    {option.name}
                                </span>
                                {!option.isAvailable ? (
                                    <span className="shrink-0 text-xs">
                                        em falta
                                    </span>
                                ) : (
                                    option.price > 0 && (
                                        <span className="shrink-0 font-medium">
                                            + {formatPrice(option.price)}
                                        </span>
                                    )
                                )}
                            </label>
                        </li>
                    )
                })}
            </ul>
        </fieldset>
    )
}

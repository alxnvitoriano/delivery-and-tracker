import {
    CheckIcon,
    ClipboardListIcon,
    CreditCardIcon,
    MapPinIcon,
    type LucideIcon,
} from 'lucide-react'
import type { CheckoutStep } from '../../types'

const STEPS: { id: CheckoutStep; label: string; icon: LucideIcon }[] = [
    { id: 'address', label: 'Endereço', icon: MapPinIcon },
    { id: 'payment', label: 'Pagamento', icon: CreditCardIcon },
    { id: 'review', label: 'Revisão', icon: ClipboardListIcon },
]

interface CheckoutStepperProps {
    currentStep: CheckoutStep
    onStepClick: (step: CheckoutStep) => void
    disabled?: boolean
}

const CheckoutStepper = ({
    currentStep,
    onStepClick,
    disabled = false,
}: CheckoutStepperProps) => {
    const currentIndex = STEPS.findIndex((step) => step.id === currentStep)

    return (
        <nav
            aria-label="Etapas do checkout"
            className="mb-8"
        >
            <ol className="flex items-center">
                {STEPS.map((step, index) => {
                    const isCompleted = index < currentIndex
                    const isCurrent = index === currentIndex
                    const Icon = isCompleted ? CheckIcon : step.icon

                    return (
                        <li
                            key={step.id}
                            className={`flex items-center ${index < STEPS.length - 1 ? 'flex-1' : ''}`}
                        >
                            {/* só é possível voltar para etapas já concluídas */}
                            <button
                                type="button"
                                onClick={() => onStepClick(step.id)}
                                disabled={!isCompleted || disabled}
                                aria-current={isCurrent ? 'step' : undefined}
                                className="group flex items-center gap-2.5 disabled:cursor-default"
                            >
                                <span
                                    className={`flex-center size-9 shrink-0 rounded-full border-2 transition-colors ${
                                        isCompleted
                                            ? 'border-app-green bg-app-green group-hover:bg-app-green-light text-white'
                                            : isCurrent
                                              ? 'border-app-orange bg-app-orange text-white'
                                              : 'border-app-border text-app-text-light bg-white'
                                    }`}
                                >
                                    <Icon className="size-4" />
                                </span>
                                <span
                                    className={`text-sm font-medium sm:block ${isCurrent ? 'block' : 'hidden'} ${
                                        isCurrent || isCompleted
                                            ? 'text-app-green'
                                            : 'text-app-text-light'
                                    }`}
                                >
                                    {step.label}
                                </span>
                            </button>

                            {index < STEPS.length - 1 && (
                                <span
                                    className={`mx-3 h-0.5 flex-1 rounded-full transition-colors ${
                                        isCompleted
                                            ? 'bg-app-green'
                                            : 'bg-app-border'
                                    }`}
                                />
                            )}
                        </li>
                    )
                })}
            </ol>
        </nav>
    )
}

export default CheckoutStepper

import type { InputHTMLAttributes } from 'react'
import type { VehicleType } from '../../types'
import { inputClass } from '../../utils/form'
import {
    formatCnh,
    formatCpf,
    formatPlate,
    needsLicense,
    type PartnerField,
    type PartnerForm,
} from '../../utils/partner'
import { VEHICLE_OPTIONS } from '../Admin/vehicleOptions'
import { Field, type FieldInputProps } from '../FormField'

type TextField = Exclude<PartnerField, 'vehicleType'>

// o que a pessoa digita já sai no formato do documento
const FORMATTERS: Partial<Record<TextField, (value: string) => string>> = {
    cpf: formatCpf,
    cnh: formatCnh,
    plate: formatPlate,
}

interface Props {
    form: PartnerForm
    errors: Partial<Record<PartnerField, string>>
    onChange: (field: PartnerField, value: string) => void
}

// Dados do entregador que a loja confere, iguais no cadastro e na correção
export default function PartnerFields({ form, errors, onChange }: Props) {
    const input =
        (field: TextField, attrs: InputHTMLAttributes<HTMLInputElement>) =>
        (props: FieldInputProps) => (
            <input
                {...props}
                {...attrs}
                required
                value={form[field]}
                onChange={(e) =>
                    onChange(
                        field,
                        FORMATTERS[field]?.(e.target.value) ?? e.target.value
                    )
                }
                className={inputClass(errors[field])}
            />
        )

    return (
        <>
            <Field
                label="Nome completo"
                error={errors.name}
                hint="Como está no documento."
            >
                {input('name', {
                    type: 'text',
                    maxLength: 100,
                    autoComplete: 'name',
                })}
            </Field>
            <Field
                label="Telefone"
                error={errors.phone}
                hint="A loja e os clientes usam para falar com você."
            >
                {input('phone', {
                    type: 'tel',
                    maxLength: 20,
                    autoComplete: 'tel',
                    placeholder: '(73) 99999-0000',
                })}
            </Field>
            <Field
                label="CPF"
                error={errors.cpf}
            >
                {input('cpf', {
                    type: 'text',
                    inputMode: 'numeric',
                    autoComplete: 'off',
                    placeholder: '000.000.000-00',
                })}
            </Field>
            <Field
                label="Veículo"
                error={errors.vehicleType}
            >
                {(props) => (
                    <select
                        {...props}
                        value={form.vehicleType}
                        onChange={(e) =>
                            onChange(
                                'vehicleType',
                                e.target.value as VehicleType
                            )
                        }
                        className={inputClass(errors.vehicleType)}
                    >
                        {VEHICLE_OPTIONS.map((option) => (
                            <option
                                key={option.value}
                                value={option.value}
                            >
                                {option.label}
                            </option>
                        ))}
                    </select>
                )}
            </Field>
            {needsLicense(form.vehicleType) && (
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                        label="Número da CNH"
                        error={errors.cnh}
                        hint="Os 11 números do registro."
                    >
                        {input('cnh', {
                            type: 'text',
                            inputMode: 'numeric',
                            autoComplete: 'off',
                        })}
                    </Field>
                    <Field
                        label="Placa"
                        error={errors.plate}
                    >
                        {input('plate', {
                            type: 'text',
                            autoCapitalize: 'characters',
                            autoComplete: 'off',
                            placeholder: 'ABC1D23',
                        })}
                    </Field>
                </div>
            )}
        </>
    )
}

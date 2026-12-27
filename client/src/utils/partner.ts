import type { User, VehicleType } from '../types'

// Cadastro do entregador: os mesmos dados no cadastro público e na correção. A API
// confere tudo de novo e guarda os documentos sem pontuação.

// o que vai para a API; bicicleta não leva CNH nem placa
export interface PartnerRegistration {
    name: string
    phone: string
    vehicleType: VehicleType
    cpf: string
    cnh?: string
    plate?: string
}

export const PARTNER_FIELDS = [
    'name',
    'phone',
    'vehicleType',
    'cpf',
    'cnh',
    'plate',
] as const
export type PartnerField = (typeof PARTNER_FIELDS)[number]

export type PartnerForm = Record<
    Exclude<PartnerField, 'vehicleType'>,
    string
> & {
    vehicleType: VehicleType
}

export const EMPTY_PARTNER_FORM: PartnerForm = {
    name: '',
    phone: '',
    vehicleType: 'bike',
    cpf: '',
    cnh: '',
    plate: '',
}

// veículo com motor pede habilitação e placa
export const needsLicense = (vehicle: VehicleType) => vehicle !== 'bicycle'

// "52998224725" vira "529.982.247-25"; aceita o número ainda incompleto,
// para formatar enquanto a pessoa digita
export const formatCpf = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 11)
    return digits
        .replace(/^(\d{3})(\d)/, '$1.$2')
        .replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2')
        .replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, '$1-$2')
}

export const formatCnh = (value: string) =>
    value.replace(/\D/g, '').slice(0, 11)

// placa sem hífen, em maiúsculas: ABC1D23 (Mercosul) ou ABC1234
export const formatPlate = (value: string) =>
    value
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 7)

// o formulário de correção começa com o que já está guardado
export const partnerFormOf = (user: User): PartnerForm => ({
    name: user.name,
    phone: user.phone,
    vehicleType: user.deliveryPartner?.vehicleType ?? 'bike',
    cpf: formatCpf(user.deliveryPartner?.cpf ?? ''),
    cnh: user.deliveryPartner?.cnh ?? '',
    plate: user.deliveryPartner?.plate ?? '',
})

export const toRegistration = (form: PartnerForm): PartnerRegistration => {
    const base = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        vehicleType: form.vehicleType,
        cpf: form.cpf,
    }
    return needsLicense(form.vehicleType)
        ? { ...base, cnh: form.cnh, plate: form.plate }
        : base
}

// o link que a loja manda para quem vai entregar por ela
export const partnerInviteUrl = (origin: string, slug: string) =>
    `${origin}/cadastrar-entregador?loja=${encodeURIComponent(slug)}`

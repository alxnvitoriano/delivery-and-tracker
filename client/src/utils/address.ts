// As 27 UFs, as mesmas que a API aceita (server/src/enums/BrazilianState.ts)
export const BRAZILIAN_STATES = [
    { uf: 'AC', name: 'Acre' },
    { uf: 'AL', name: 'Alagoas' },
    { uf: 'AP', name: 'Amapá' },
    { uf: 'AM', name: 'Amazonas' },
    { uf: 'BA', name: 'Bahia' },
    { uf: 'CE', name: 'Ceará' },
    { uf: 'DF', name: 'Distrito Federal' },
    { uf: 'ES', name: 'Espírito Santo' },
    { uf: 'GO', name: 'Goiás' },
    { uf: 'MA', name: 'Maranhão' },
    { uf: 'MT', name: 'Mato Grosso' },
    { uf: 'MS', name: 'Mato Grosso do Sul' },
    { uf: 'MG', name: 'Minas Gerais' },
    { uf: 'PA', name: 'Pará' },
    { uf: 'PB', name: 'Paraíba' },
    { uf: 'PR', name: 'Paraná' },
    { uf: 'PE', name: 'Pernambuco' },
    { uf: 'PI', name: 'Piauí' },
    { uf: 'RJ', name: 'Rio de Janeiro' },
    { uf: 'RN', name: 'Rio Grande do Norte' },
    { uf: 'RS', name: 'Rio Grande do Sul' },
    { uf: 'RO', name: 'Rondônia' },
    { uf: 'RR', name: 'Roraima' },
    { uf: 'SC', name: 'Santa Catarina' },
    { uf: 'SP', name: 'São Paulo' },
    { uf: 'SE', name: 'Sergipe' },
    { uf: 'TO', name: 'Tocantins' },
] as const

// a API guarda só os 8 dígitos; na tela, 39800-000
export const formatZip = (zip: string) =>
    zip.replace(/^(\d{5})(\d{3})$/, '$1-$2')

// máscara enquanto o cliente digita
export const maskZip = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 8)
    return digits.length > 5
        ? `${digits.slice(0, 5)}-${digits.slice(5)}`
        : digits
}

// --- Endereço em partes ---
// A API guarda rua, número, complemento e bairro numa linha só ("address"):
// "Rua das Flores, 120 - Apto 2, Centro". O formulário separa as partes.

export interface LocationDraft {
    // CEP com máscara, como digitado
    zip: string
    street: string
    number: string
    complement: string
    district: string
    city: string
    state: string
    lat: number | null
    lng: number | null
}

export type LocationErrors = Partial<Record<keyof LocationDraft, string>>

export const EMPTY_LOCATION: LocationDraft = {
    zip: '',
    street: '',
    number: '',
    complement: '',
    district: '',
    city: '',
    state: '',
    lat: null,
    lng: null,
}

// tamanho da linha na API
export const ADDRESS_MAX_LENGTH = 200

const clean = (value: string) => value.replace(/\s+/g, ' ').trim()

export const composeAddress = (draft: LocationDraft) => {
    const number = clean(draft.number) || 's/n'
    const complement = clean(draft.complement)
    return [
        clean(draft.street),
        complement ? `${number} - ${complement}` : number,
        clean(draft.district),
    ]
        .filter(Boolean)
        .join(', ')
}

// O caminho de volta, para editar: "rua, número[ - complemento], bairro".
// Endereço antigo em outro formato fica inteiro na rua, para a pessoa ajustar.
export const parseAddress = (
    address: string
): Pick<LocationDraft, 'street' | 'number' | 'complement' | 'district'> => {
    const parts = address.split(',').map(clean)
    const [street = '', numberPart = '', ...rest] = parts
    const numberMatch = /^(\d+[a-z]?|s\/n)(?:\s+-\s+(.+))?$/i.exec(numberPart)
    if (parts.length < 2 || !numberMatch)
        return {
            street: clean(address),
            number: '',
            complement: '',
            district: '',
        }
    return {
        street,
        number: numberMatch[1]!.toLowerCase() === 's/n' ? '' : numberMatch[1]!,
        complement: numberMatch[2] ?? '',
        district: rest.join(', '),
    }
}

// as mesmas regras da API, para avisar antes de enviar
export const validateLocation = (draft: LocationDraft): LocationErrors => {
    const errors: LocationErrors = {}
    if (draft.zip.replace(/\D/g, '').length !== 8)
        errors.zip = 'O CEP tem 8 dígitos.'
    if (clean(draft.street).length < 3) errors.street = 'Informe a rua.'
    if (!clean(draft.district)) errors.district = 'Informe o bairro.'
    if (clean(draft.city).length < 2) errors.city = 'Informe a cidade.'
    if (!draft.state) errors.state = 'Escolha o estado.'
    if (composeAddress(draft).length > ADDRESS_MAX_LENGTH)
        errors.street = 'Endereço longo demais: encurte o complemento.'
    if (draft.lat === null || draft.lng === null)
        errors.lat = 'Marque no mapa o ponto exato da entrega.'
    return errors
}

// erros da API (campos address/city/state/zip/lat) nos campos do formulário
export const locationErrorsFromApi = (
    details: Record<string, string>
): LocationErrors => {
    const errors: LocationErrors = {}
    if (details.address) errors.street = details.address
    if (details.city) errors.city = details.city
    if (details.state) errors.state = details.state
    if (details.zip) errors.zip = details.zip
    if (details.lat ?? details.lng) errors.lat = details.lat ?? details.lng
    return errors
}

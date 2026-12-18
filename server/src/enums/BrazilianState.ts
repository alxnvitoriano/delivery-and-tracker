// Siglas das 27 unidades da federação, aceitas no endereço de entrega
export const BRAZILIAN_STATES = [
    'AC',
    'AL',
    'AP',
    'AM',
    'BA',
    'CE',
    'DF',
    'ES',
    'GO',
    'MA',
    'MT',
    'MS',
    'MG',
    'PA',
    'PB',
    'PR',
    'PE',
    'PI',
    'RJ',
    'RN',
    'RS',
    'RO',
    'RR',
    'SC',
    'SP',
    'SE',
    'TO',
] as const

export type BrazilianState = (typeof BRAZILIAN_STATES)[number]

// nome do estado (sem acento, minúsculo) -> sigla; os serviços de mapa devolvem o nome
const STATE_BY_NAME: Record<string, BrazilianState> = {
    acre: 'AC',
    alagoas: 'AL',
    amapa: 'AP',
    amazonas: 'AM',
    bahia: 'BA',
    ceara: 'CE',
    'distrito federal': 'DF',
    'espirito santo': 'ES',
    goias: 'GO',
    maranhao: 'MA',
    'mato grosso': 'MT',
    'mato grosso do sul': 'MS',
    'minas gerais': 'MG',
    para: 'PA',
    paraiba: 'PB',
    parana: 'PR',
    pernambuco: 'PE',
    piaui: 'PI',
    'rio de janeiro': 'RJ',
    'rio grande do norte': 'RN',
    'rio grande do sul': 'RS',
    rondonia: 'RO',
    roraima: 'RR',
    'santa catarina': 'SC',
    'sao paulo': 'SP',
    sergipe: 'SE',
    tocantins: 'TO',
}

// "Bahia" ou "BA" -> "BA"; nome desconhecido -> null
export const stateFromName = (value: string | undefined): BrazilianState | null => {
    if (!value) return null
    const upper = value.trim().toUpperCase()
    if (isBrazilianState(upper)) return upper
    const key = value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
    return STATE_BY_NAME[key] ?? null
}

export const isBrazilianState = (value: string): value is BrazilianState =>
    (BRAZILIAN_STATES as readonly string[]).includes(value)

import { Errors } from '../errors/AppError.js'
import { InputReader, type MoneyRange, type StringRule } from './InputReader.js'
import { ID_RULE, UUID_PATTERN } from './rules.js'

export const OPTION_GROUP_NOT_FOUND_MESSAGE = 'Grupo de adicionais não encontrado.'
export const OPTION_NOT_FOUND_MESSAGE = 'Opção não encontrada.'

// até 40 opções por grupo
const OPTIONS_SIZE = { min: 1, max: 40 }
const MAX_PRODUCTS = 500
const GROUP_NAME_RULE: StringRule = { min: 2, max: 60, collapseSpaces: true }
const OPTION_NAME_RULE: StringRule = { min: 1, max: 60, collapseSpaces: true }
// quanto a opção soma ao preço: de 0 (não muda) a R$ 1.000,00
const OPTION_PRICE_RANGE: MoneyRange = { minCents: 0, maxCents: 100_000 }

const GROUP_FIELDS = ['name', 'minChoices', 'maxChoices', 'options', 'productIds'] as const
const OPTION_FIELDS = ['id', 'name', 'price', 'isAvailable'] as const

export interface OptionInput {
    // o de uma opção que já existe no grupo; ausente nas novas
    id?: string
    name: string
    priceCents: number
    isAvailable: boolean
}

export interface OptionGroupInput {
    name: string
    // 0: o grupo é opcional
    minChoices: number
    maxChoices: number
    // na ordem de exibição
    options: OptionInput[]
    // produtos em que o grupo vale
    productIds: string[]
}

export interface CreateOptionGroupInput extends OptionGroupInput {
    // o LOJISTA pode omitir: é sempre a loja dele
    storeId?: string
}

export const validateOptionGroupId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound(OPTION_GROUP_NOT_FOUND_MESSAGE)
    return id
}

export const validateOptionId = (id: unknown): string => {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) throw Errors.notFound(OPTION_NOT_FOUND_MESSAGE)
    return id
}

// GET /api/option-groups?storeId=
export const validateListOptionGroupsQuery = (query: unknown): { storeId?: string } => {
    const reader = new InputReader(query, ['storeId'])
    const input = { storeId: reader.optionalString('storeId', ID_RULE) }
    reader.finish()
    return input
}

// POST /api/option-groups: preços em reais no corpo (2.5 = R$ 2,50)
export const validateCreateOptionGroup = (body: unknown): CreateOptionGroupInput => {
    const reader = new InputReader(body, [...GROUP_FIELDS, 'storeId'])
    const input = { ...readGroup(reader), storeId: reader.optionalString('storeId', ID_RULE) }
    reader.finish()
    return input
}

// PUT /api/option-groups/:id: o grupo inteiro; o que não vier sai
export const validateUpdateOptionGroup = (body: unknown): OptionGroupInput => {
    const reader = new InputReader(body, GROUP_FIELDS)
    const input = readGroup(reader)
    reader.finish()
    return input
}

function readGroup(reader: InputReader): OptionGroupInput {
    const input: OptionGroupInput = {
        name: reader.requiredString('name', GROUP_NAME_RULE),
        minChoices: reader.requiredInteger('minChoices', { min: 0, max: OPTIONS_SIZE.max }),
        maxChoices: reader.requiredInteger('maxChoices', { min: 1, max: OPTIONS_SIZE.max }),
        options: reader.requiredList('options', OPTIONS_SIZE, OPTION_FIELDS, (option) => ({
            id: option.optionalString('id', ID_RULE),
            name: option.requiredString('name', OPTION_NAME_RULE),
            priceCents: option.requiredMoney('price', OPTION_PRICE_RANGE),
            isAvailable: option.optionalBoolean('isAvailable') ?? true,
        })),
        productIds: reader.optionalStringList('productIds', MAX_PRODUCTS, ID_RULE) ?? [],
    }
    if (input.minChoices > input.maxChoices) {
        reader.invalid('minChoices', 'O mínimo não pode passar do máximo de escolhas.')
    }
    if (input.options.length > 0 && input.maxChoices > input.options.length) {
        reader.invalid('maxChoices', 'O máximo não pode passar da quantidade de opções.')
    }
    return input
}

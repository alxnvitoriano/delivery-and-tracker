import type { Prisma, PrismaClient } from '../generated/prisma/client.js'

// O grupo com as opções, na ordem da loja, e os produtos em que vale
export const OPTION_GROUP_DETAILS = {
    options: { orderBy: { position: 'asc' } },
    products: { select: { id: true } },
} satisfies Prisma.OptionGroupInclude

export type OptionGroupDetails = Prisma.OptionGroupGetPayload<{ include: typeof OPTION_GROUP_DETAILS }>

export interface OptionData {
    id: string
    name: string
    priceCents: number
    isAvailable: boolean
}

export interface OptionGroupData {
    name: string
    // 0: o grupo é opcional
    minChoices: number
    maxChoices: number
    // na ordem de exibição
    options: OptionData[]
    // produtos da mesma loja
    productIds: string[]
}

export interface OptionGroupRepository {
    // os obrigatórios primeiro, depois na ordem de criação (como no produto)
    listByStore(storeId: string): Promise<OptionGroupDetails[]>
    findById(id: string): Promise<OptionGroupDetails | null>
    create(storeId: string, data: OptionGroupData): Promise<OptionGroupDetails>
    // troca o grupo inteiro: opções e produtos que não vierem saem
    update(id: string, data: OptionGroupData): Promise<OptionGroupDetails>
    // só esta opção: duas pessoas da loja mexendo ao mesmo tempo não desfazem a
    // mudança uma da outra. null se a opção não é do grupo
    setOptionAvailability(id: string, optionId: string, isAvailable: boolean): Promise<OptionGroupDetails | null>
    // os pedidos já feitos guardam a própria cópia das opções
    delete(id: string): Promise<void>
}

// várias consultas na mesma transação: folga para a latência até a Neon
const TRANSACTION_OPTIONS = { timeout: 20_000 }

export class PrismaOptionGroupRepository implements OptionGroupRepository {
    constructor(private readonly prisma: PrismaClient) {}

    listByStore(storeId: string) {
        return this.prisma.optionGroup.findMany({
            where: { storeId },
            include: OPTION_GROUP_DETAILS,
            orderBy: [{ minChoices: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
        })
    }

    findById(id: string) {
        return this.prisma.optionGroup.findUnique({ where: { id }, include: OPTION_GROUP_DETAILS })
    }

    create(storeId: string, { options, productIds, ...group }: OptionGroupData) {
        return this.prisma.optionGroup.create({
            data: {
                ...group,
                storeId,
                options: { createMany: { data: withPosition(options) } },
                products: { connect: productIds.map((id) => ({ id })) },
            },
            include: OPTION_GROUP_DETAILS,
        })
    }

    update(id: string, { options, productIds, ...group }: OptionGroupData) {
        return this.prisma.$transaction(async (tx) => {
            // primeiro o grupo: a linha dele fica travada, e duas edições ao
            // mesmo tempo não misturam as opções uma da outra
            await tx.optionGroup.update({ where: { id }, data: group })
            await tx.option.deleteMany({ where: { groupId: id } })
            await tx.option.createMany({ data: withPosition(options).map((option) => ({ ...option, groupId: id })) })
            return tx.optionGroup.update({
                where: { id },
                data: { products: { set: productIds.map((productId) => ({ id: productId })) } },
                include: OPTION_GROUP_DETAILS,
            })
        }, TRANSACTION_OPTIONS)
    }

    async setOptionAvailability(id: string, optionId: string, isAvailable: boolean) {
        const { count } = await this.prisma.option.updateMany({
            where: { id: optionId, groupId: id },
            data: { isAvailable },
        })
        return count === 0 ? null : this.findById(id)
    }

    async delete(id: string) {
        await this.prisma.optionGroup.delete({ where: { id } })
    }
}

const withPosition = (options: OptionData[]) => options.map((option, position) => ({ ...option, position }))

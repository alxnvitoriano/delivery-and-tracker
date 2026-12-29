import { OFFLINE_PAYMENT_METHODS, OrderStatus, PaymentStatus, type PaymentMethod } from '../enums/OrderStatus.js'
import { UserRole } from '../enums/UserRole.js'
import { OrderItemChangedError } from '../errors/AppError.js'
import { Prisma, type PrismaClient } from '../generated/prisma/client.js'
import type { ChosenOption } from '../types/order.js'
import { currentUnitPrice } from '../utils/productOptions.js'
import { BUSINESS_TIME_ZONE, type DailyRevenue, type DayRange, type RevenueSum } from '../utils/revenuePeriods.js'

// O pedido com tudo que as respostas mostram: itens na ordem do carrinho,
// linha do tempo, loja, cliente e entregador
export const ORDER_DETAILS = {
    // o ponto da loja é a partida da rota até o cliente; o endereço é onde o
    // entregador retira, e o telefone é o contato do cliente com a loja
    store: {
        select: {
            id: true,
            slug: true,
            name: true,
            phone: true,
            address: true,
            city: true,
            state: true,
            lat: true,
            lng: true,
        },
    },
    items: { orderBy: { id: 'asc' }, include: { options: { orderBy: { id: 'asc' } } } },
    statusHistory: { orderBy: { id: 'asc' } },
    user: { select: { id: true, name: true, email: true, phone: true } },
    deliveryPartner: { select: { vehicleType: true, user: { select: { id: true, name: true, phone: true } } } },
    payment: true,
} as const satisfies Prisma.OrderInclude

export type OrderDetails = Prisma.OrderGetPayload<{ include: typeof ORDER_DETAILS }>

// endereço copiado para o pedido
export interface ShippingSnapshot {
    label: string
    address: string
    city: string
    state: string
    zip: string
    lat: number | null
    lng: number | null
}

export interface NewOrderItem {
    productId: string
    name: string
    image: string
    unit: string
    // uma unidade, já com as opções
    priceCents: number
    quantity: number
    // cópia dos adicionais escolhidos; o id serve só para conferir o preço
    options: ChosenOption[]
}

// pagamento online: nasce pendente, com o valor do pedido
export interface NewPaymentData {
    // conta da loja que recebe
    accountId: string
    amountCents: number
    // parte da plataforma, separada na hora do pagamento
    applicationFeeCents: number
    // Pix: prazo para pagar; cartão: null
    expiresAt: Date | null
}

// o que muda no pagamento online (campo ausente fica como está)
export interface PaymentUpdate {
    status?: PaymentStatus
    statusDetail?: string
    providerPaymentId?: string
    pixQrCode?: string | null
    pixQrCodeBase64?: string | null
    pixTicketUrl?: string | null
    checkedAt?: Date
    refundedAt?: Date | null
}

export interface NewOrderData {
    userId: string
    storeId: string
    // PENDING (na entrega) ou AWAITING_PAYMENT (online)
    status: OrderStatus
    paymentMethod: PaymentMethod
    // só nos pedidos pagos online
    payment: NewPaymentData | null
    changeForCents: number | null
    subtotalCents: number
    deliveryFeeCents: number
    totalCents: number
    // parte da plataforma
    platformFeeCents: number
    shipping: ShippingSnapshot
    deliveryCode: string
    // na ordem do carrinho
    items: NewOrderItem[]
}

export interface OrderListFilter {
    // pedidos de uma loja
    storeId?: string
    // pedidos de um cliente
    userId?: string
    // entregas de um entregador (id do usuário)
    partnerUserId?: string
    statuses?: readonly OrderStatus[]
    // lista da loja: pedido online só aparece depois de pago (ou se o estorno falhou)
    storeVisible?: boolean
    skip: number
    take: number
}

export interface RevenueFilter {
    storeId?: string
    fromDay: string
}

// o que uma loja vendeu, e quanto disso é da plataforma
export interface StoreFees extends RevenueSum {
    store: { id: string; slug: string; name: string }
    // a parte de platformFeeCents que veio de pagamento online: o Mercado Pago já a
    // separou para a plataforma. O resto a loja recebeu na entrega e deve.
    onlineFeeCents: number
}

export interface PaymentCheckFilter {
    now: Date
    // consulta de novo os pagamentos vistos antes disso
    checkedBefore: Date
    limit: number
}

export interface StatusChange {
    orderId: string
    // a mudança só acontece se o pedido ainda estiver numa destas etapas...
    from: readonly OrderStatus[]
    // ...e com este entregador (id do perfil; null = sem entregador)
    expectedPartnerId: string | null
    to: OrderStatus
    // ausente mantém o entregador; null tira
    deliveryPartnerId?: string | null
    paidAt?: Date
    // null: mudança automática (pagamento aprovado, Pix vencido)
    actorRole: UserRole | null
    // motivo, entregador atribuído etc.; vai para a linha do tempo
    note: string
    // muda o pagamento online na mesma transação
    payment?: PaymentUpdate
}

export interface PartnerLocation {
    lat: number
    lng: number
    at: Date
}

export interface OrderRepository {
    // Grava o pedido. Lança OrderItemChangedError, sem gravar nada, se um produto
    // mudou de preço, saiu da loja ou ficou indisponível depois da cotação.
    create(data: NewOrderData): Promise<OrderDetails>
    findById(id: string): Promise<OrderDetails | null>
    // mais recentes primeiro
    list(filter: OrderListFilter): Promise<{ items: OrderDetails[]; total: number }>
    // Pedidos entregues a partir de um dia (AAAA-MM-DD, horário de Brasília),
    // somados por dia da entrega; dia sem entrega não vem. Sem storeId, todas
    // as lojas.
    dailyRevenue(filter: RevenueFilter): Promise<DailyRevenue[]>
    // Pedidos entregues entre dois dias (inclusive, horário de Brasília), somados
    // por loja, da maior taxa para a menor. Loja sem entrega não vem.
    feesByStore(range: DayRange): Promise<StoreFees[]>
    // o cliente já recebeu este produto em algum pedido
    hasReceived(userId: string, productId: string): Promise<boolean>
    // Muda a etapa e registra na linha do tempo. Devolve null, sem mudar nada,
    // se o pedido mudou de etapa ou de entregador desde a leitura. Apaga a
    // posição do entregador, que só vale para a etapa "saiu para entrega".
    changeStatus(change: StatusChange): Promise<OrderDetails | null>
    // Grava a posição nos pedidos que estão saindo para entrega com este
    // entregador (id do usuário); devolve quantos receberam.
    updatePartnerLocation(partnerUserId: string, location: PartnerLocation): Promise<number>
    // Conta uma tentativa errada do código. Na tentativa maxAttempts, zera a
    // contagem e bloqueia o código até lockedUntil; devolve true nesse caso.
    registerFailedCodeAttempt(id: string, maxAttempts: number, lockedUntil: Date): Promise<boolean>
    // Pagamento online, sem mudar a etapa do pedido
    updatePayment(orderId: string, update: PaymentUpdate): Promise<OrderDetails>
    // pedido pelo id do pagamento no Mercado Pago
    findByProviderPaymentId(providerPaymentId: string): Promise<OrderDetails | null>
    // Pedidos aguardando pagamento que precisam de uma consulta ao Mercado Pago:
    // Pix vencido ou sem consulta recente. Os mais antigos primeiro.
    listPaymentsToCheck(filter: PaymentCheckFilter): Promise<OrderDetails[]>
}

const NO_PARTNER_LOCATION = { partnerLat: null, partnerLng: null, partnerLocatedAt: null }

// várias consultas na mesma transação: folga para a latência até a Neon
const TRANSACTION_OPTIONS = { timeout: 20_000 }

const NEWEST_FIRST: Prisma.OrderOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'asc' }]

export class PrismaOrderRepository implements OrderRepository {
    constructor(private readonly prisma: PrismaClient) {}

    create({ userId, shipping, items, payment, ...data }: NewOrderData) {
        return this.prisma.$transaction(async (tx) => {
            // confere de novo: a loja pode ter mexido num produto depois da cotação
            const products = await tx.product.findMany({
                where: { id: { in: items.map((item) => item.productId) }, isActive: true, isAvailable: true },
                select: {
                    id: true,
                    priceCents: true,
                    optionGroups: { select: { options: { select: { id: true, priceCents: true, isAvailable: true } } } },
                },
            })
            const byId = new Map(products.map((product) => [product.id, product]))
            const changed = items.find((item) => currentUnitPrice(byId.get(item.productId), item.options) !== item.priceCents)
            if (changed) throw new OrderItemChangedError(changed.productId)

            return tx.order.create({
                data: {
                    ...data,
                    userId,
                    shippingLabel: shipping.label,
                    shippingAddress: shipping.address,
                    shippingCity: shipping.city,
                    shippingState: shipping.state,
                    shippingZip: shipping.zip,
                    shippingLat: shipping.lat,
                    shippingLng: shipping.lng,
                    items: {
                        create: items.map(({ options, ...item }) => ({
                            ...item,
                            options: { createMany: { data: options.map(({ id: _id, ...option }) => option) } },
                        })),
                    },
                    payment: payment ? { create: payment } : undefined,
                    statusHistory: { create: { status: data.status, actorRole: UserRole.CLIENTE } },
                },
                include: ORDER_DETAILS,
            })
        }, TRANSACTION_OPTIONS)
    }

    findById(id: string) {
        return this.prisma.order.findUnique({ where: { id }, include: ORDER_DETAILS })
    }

    async hasReceived(userId: string, productId: string) {
        const order = await this.prisma.order.findFirst({
            where: { userId, status: OrderStatus.DELIVERED, items: { some: { productId } } },
            select: { id: true },
        })
        return order !== null
    }

    async list({ skip, take, ...filter }: OrderListFilter) {
        const where = toWhere(filter)
        const [items, total] = await Promise.all([
            this.prisma.order.findMany({ where, include: ORDER_DETAILS, orderBy: NEWEST_FIRST, skip, take }),
            this.prisma.order.count({ where }),
        ])
        return { items, total }
    }

    changeStatus({
        orderId,
        from,
        expectedPartnerId,
        to,
        deliveryPartnerId,
        paidAt,
        actorRole,
        note,
        payment,
    }: StatusChange) {
        return this.prisma.$transaction(async (tx) => {
            // update condicional: se outra requisição mudou o pedido antes, nada acontece
            const { count } = await tx.order.updateMany({
                where: { id: orderId, status: { in: [...from] }, deliveryPartnerId: expectedPartnerId },
                data: { status: to, deliveryPartnerId, paidAt, ...NO_PARTNER_LOCATION },
            })
            if (count === 0) return null

            if (payment) await tx.payment.update({ where: { orderId }, data: payment })
            await tx.orderStatusEvent.create({ data: { orderId, status: to, actorRole, note } })
            return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_DETAILS })
        }, TRANSACTION_OPTIONS)
    }

    async dailyRevenue({ storeId, fromDay }: RevenueFilter) {
        // o banco guarda as horas em UTC, sem fuso: a primeira conversão diz isso, a
        // segunda leva para Brasília
        const rows = await this.prisma.$queryRaw<({ day: string } & RawSum)[]>`
            SELECT to_char(e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE}::text, 'YYYY-MM-DD') AS "day",
                   SUM(o."totalCents" - o."platformFeeCents")::bigint AS "totalCents",
                   SUM(o."platformFeeCents")::bigint AS "platformFeeCents",
                   COUNT(*)::bigint AS "orders"
            FROM "Order" o
            JOIN "OrderStatusEvent" e ON e."orderId" = o."id" AND e."status" = 'DELIVERED'
            WHERE o."status" = 'DELIVERED'
              ${storeId === undefined ? Prisma.empty : Prisma.sql`AND o."storeId" = ${storeId}`}
              AND e."createdAt" >= ${fromDay}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE}::text AT TIME ZONE 'UTC'
            GROUP BY 1
            ORDER BY 1`
        return rows.map(({ day, ...sum }) => ({ day, ...toRevenueSum(sum) }))
    }

    async feesByStore({ start, end }: DayRange) {
        const rows = await this.prisma.$queryRaw<(StoreFees['store'] & RawSum & { onlineFeeCents: bigint })[]>`
            SELECT s."id", s."slug", s."name",
                   SUM(o."totalCents" - o."platformFeeCents")::bigint AS "totalCents",
                   SUM(o."platformFeeCents")::bigint AS "platformFeeCents",
                   COALESCE(SUM(p."applicationFeeCents"), 0)::bigint AS "onlineFeeCents",
                   COUNT(*)::bigint AS "orders"
            FROM "Order" o
            JOIN "OrderStatusEvent" e ON e."orderId" = o."id" AND e."status" = 'DELIVERED'
            JOIN "Store" s ON s."id" = o."storeId"
            LEFT JOIN "Payment" p ON p."orderId" = o."id"
            WHERE o."status" = 'DELIVERED'
              AND e."createdAt" >= ${start}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE}::text AT TIME ZONE 'UTC'
              AND e."createdAt" < (${end}::timestamp + INTERVAL '1 day') AT TIME ZONE ${BUSINESS_TIME_ZONE}::text AT TIME ZONE 'UTC'
            GROUP BY s."id"
            ORDER BY "platformFeeCents" DESC, s."name"`
        return rows.map(({ id, slug, name, onlineFeeCents, ...sum }) => ({
            store: { id, slug, name },
            ...toRevenueSum(sum),
            onlineFeeCents: Number(onlineFeeCents),
        }))
    }

    async updatePartnerLocation(partnerUserId: string, { lat, lng, at }: PartnerLocation) {
        // a condição de etapa vale na gravação: um pedido entregue no meio do
        // caminho não recebe a posição
        const { count } = await this.prisma.order.updateMany({
            where: { status: OrderStatus.OUT_FOR_DELIVERY, deliveryPartner: { userId: partnerUserId } },
            data: { partnerLat: lat, partnerLng: lng, partnerLocatedAt: at },
        })
        return count
    }

    registerFailedCodeAttempt(id: string, maxAttempts: number, lockedUntil: Date) {
        return this.prisma.$transaction(async (tx) => {
            // incremento atômico: tentativas simultâneas não se perdem na contagem
            const { deliveryCodeAttempts } = await tx.order.update({
                where: { id },
                data: { deliveryCodeAttempts: { increment: 1 } },
                select: { deliveryCodeAttempts: true },
            })
            if (deliveryCodeAttempts < maxAttempts) return false
            await tx.order.update({ where: { id }, data: { deliveryCodeAttempts: 0, deliveryCodeLockedUntil: lockedUntil } })
            return true
        })
    }

    async updatePayment(orderId: string, update: PaymentUpdate) {
        await this.prisma.payment.update({ where: { orderId }, data: update })
        return this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_DETAILS })
    }

    async findByProviderPaymentId(providerPaymentId: string) {
        const payment = await this.prisma.payment.findUnique({ where: { providerPaymentId }, select: { orderId: true } })
        return payment ? this.findById(payment.orderId) : null
    }

    listPaymentsToCheck({ now, checkedBefore, limit }: PaymentCheckFilter) {
        return this.prisma.order.findMany({
            where: {
                status: OrderStatus.AWAITING_PAYMENT,
                payment: {
                    status: PaymentStatus.PENDING,
                    OR: [{ expiresAt: { lte: now } }, { checkedAt: null }, { checkedAt: { lt: checkedBefore } }],
                },
            },
            include: ORDER_DETAILS,
            // primeiro os que esperam a consulta há mais tempo, para todos terem a vez
            orderBy: [{ payment: { checkedAt: { sort: 'asc', nulls: 'first' } } }, { createdAt: 'asc' }, { id: 'asc' }],
            take: limit,
        })
    }
}

// somas do Postgres chegam como bigint
type RawSum = Record<keyof RevenueSum, bigint>

const toRevenueSum = ({ totalCents, platformFeeCents, orders }: RawSum): RevenueSum => ({
    totalCents: Number(totalCents),
    platformFeeCents: Number(platformFeeCents),
    orders: Number(orders),
})

function toWhere({
    storeId,
    userId,
    partnerUserId,
    statuses,
    storeVisible,
}: Omit<OrderListFilter, 'skip' | 'take'>): Prisma.OrderWhereInput {
    return {
        storeId,
        userId,
        // na entrega aparece logo; online, só com o pagamento aprovado. Um pedido
        // cancelado antes da aprovação aparece se o estorno falhar, para tentar de novo.
        OR: storeVisible
            ? [
                  { paymentMethod: { in: [...OFFLINE_PAYMENT_METHODS] } },
                  { paidAt: { not: null } },
                  { payment: { status: PaymentStatus.REFUND_FAILED } },
              ]
            : undefined,
        status: statuses ? { in: [...statuses] } : undefined,
        deliveryPartner: partnerUserId ? { userId: partnerUserId } : undefined,
    }
}

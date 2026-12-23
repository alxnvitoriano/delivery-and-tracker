import { OFFLINE_PAYMENT_METHODS, OrderStatus, PaymentStatus, type PaymentMethod } from '../enums/OrderStatus.js'
import { UserRole } from '../enums/UserRole.js'
import { OrderItemChangedError } from '../errors/AppError.js'
import { Prisma, type PrismaClient } from '../generated/prisma/client.js'
import { BUSINESS_TIME_ZONE, type DailyRevenue } from '../utils/revenuePeriods.js'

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
    items: { orderBy: { id: 'asc' } },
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
    priceCents: number
    quantity: number
}

// pagamento online: nasce pendente, com o valor do pedido
export interface NewPaymentData {
    amountCents: number
    // Pix: prazo para pagar; cartão: null
    expiresAt: Date | null
}

// o que muda no pagamento online (campo ausente fica como está)
export interface PaymentUpdate {
    status?: PaymentStatus
    statusDetail?: string
    providerOrderId?: string
    providerPaymentId?: string | null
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
    // lista da loja: pedido online só aparece depois de pago
    storeVisible?: boolean
    skip: number
    take: number
}

export interface RevenueFilter {
    storeId?: string
    fromDay: string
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
    // cancelamento: devolve ao estoque o que o pedido tinha baixado
    restoreStock: boolean
    // muda o pagamento online na mesma transação
    payment?: PaymentUpdate
}

export interface PartnerLocation {
    lat: number
    lng: number
    at: Date
}

export interface OrderRepository {
    // Baixa o estoque e grava o pedido numa transação. Lança
    // OrderItemChangedError, sem gravar nada, se um produto mudou de preço,
    // saiu da loja ou ficou sem estoque depois da cotação.
    create(data: NewOrderData): Promise<OrderDetails>
    findById(id: string): Promise<OrderDetails | null>
    // mais recentes primeiro
    list(filter: OrderListFilter): Promise<{ items: OrderDetails[]; total: number }>
    // Pedidos entregues a partir de um dia (AAAA-MM-DD, horário de Brasília),
    // somados por dia da entrega; dia sem entrega não vem. Sem storeId, todas
    // as lojas.
    dailyRevenue(filter: RevenueFilter): Promise<DailyRevenue[]>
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
    // pedido pelo id da order no Mercado Pago
    findByProviderOrderId(providerOrderId: string): Promise<OrderDetails | null>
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
            // Baixa condicional: só se o produto segue ativo, com o preço cotado e
            // estoque suficiente. Sempre na ordem do id, para que dois pedidos com
            // os mesmos produtos não se travem um ao outro.
            for (const item of [...items].sort(byProductId)) {
                const { count } = await tx.product.updateMany({
                    where: {
                        id: item.productId,
                        isActive: true,
                        priceCents: item.priceCents,
                        stock: { gte: item.quantity },
                    },
                    data: { stock: { decrement: item.quantity } },
                })
                if (count === 0) throw new OrderItemChangedError(item.productId)
            }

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
                    items: { create: items },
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
        restoreStock,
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
            if (restoreStock) {
                const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { productId: 'asc' } })
                for (const { productId, quantity } of items) {
                    if (productId) await tx.product.update({ where: { id: productId }, data: { stock: { increment: quantity } } })
                }
            }
            await tx.orderStatusEvent.create({ data: { orderId, status: to, actorRole, note } })
            return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_DETAILS })
        }, TRANSACTION_OPTIONS)
    }

    async dailyRevenue({ storeId, fromDay }: RevenueFilter) {
        // o banco guarda as horas em UTC, sem fuso: a primeira conversão diz isso, a
        // segunda leva para Brasília
        const rows = await this.prisma.$queryRaw<{ day: string; totalCents: bigint; orders: bigint }[]>`
            SELECT to_char(e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE}::text, 'YYYY-MM-DD') AS "day",
                   SUM(o."totalCents")::bigint AS "totalCents",
                   COUNT(*)::bigint AS "orders"
            FROM "Order" o
            JOIN "OrderStatusEvent" e ON e."orderId" = o."id" AND e."status" = 'DELIVERED'
            WHERE o."status" = 'DELIVERED'
              ${storeId === undefined ? Prisma.empty : Prisma.sql`AND o."storeId" = ${storeId}`}
              AND e."createdAt" >= ${fromDay}::timestamp AT TIME ZONE ${BUSINESS_TIME_ZONE}::text AT TIME ZONE 'UTC'
            GROUP BY 1
            ORDER BY 1`
        return rows.map(({ day, totalCents, orders }) => ({ day, totalCents: Number(totalCents), orders: Number(orders) }))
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

    async findByProviderOrderId(providerOrderId: string) {
        const payment = await this.prisma.payment.findUnique({ where: { providerOrderId }, select: { orderId: true } })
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
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: limit,
        })
    }
}

const byProductId = (a: NewOrderItem, b: NewOrderItem): number =>
    a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0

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
        // na entrega aparece logo; online, só com o pagamento aprovado
        OR: storeVisible ? [{ paymentMethod: { in: [...OFFLINE_PAYMENT_METHODS] } }, { paidAt: { not: null } }] : undefined,
        status: statuses ? { in: [...statuses] } : undefined,
        deliveryPartner: partnerUserId ? { userId: partnerUserId } : undefined,
    }
}

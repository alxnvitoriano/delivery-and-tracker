import type { OrderStatus, PaymentMethod, PaymentStatus } from '../enums/OrderStatus.js'
import type { UserRole } from '../enums/UserRole.js'
import type { Store } from '../generated/prisma/client.js'
import type { OrderDetails } from '../repositories/OrderRepository.js'
import type { ProductDetails } from '../repositories/ProductRepository.js'
import type { RevenueGrouping } from '../utils/revenuePeriods.js'

// Adicional escolhido, com o preço atual (centavos)
export interface ChosenOption {
    id: string
    groupName: string
    name: string
    priceCents: number
}

// Carrinho com os preços atuais do catálogo (centavos), antes de virar pedido
export interface PricedLine {
    product: ProductDetails
    quantity: number
    // na ordem em que aparecem no produto
    options: ChosenOption[]
    // uma unidade: o produto mais as opções
    unitPriceCents: number
}

// todos os itens são da mesma loja, que define a taxa de entrega
export interface PricedCart {
    store: Store
    lines: PricedLine[]
    subtotalCents: number
    deliveryFeeCents: number
    // taxa de serviço da plataforma, incluída no total
    platformFeeCents: number
    totalCents: number
    // null: a loja não dá frete grátis
    freeDeliveryAboveCents: number | null
}

// Rota até a casa do cliente (GET /api/orders/:id/route): sai da loja até o
// entregador sair, e da posição dele depois disso
export interface OrderRoute {
    from: 'store' | 'partner'
    distanceMeters: number
    durationSeconds: number
    // pontos [lat, lng] na ordem do caminho
    path: [number, number][]
}

export interface OrderPage {
    items: OrderDetails[]
    total: number
    page: number
    limit: number
}

// ---- formatos das respostas: valores em reais, como o front exibe ----

export interface PublicItemOption {
    groupName: string
    name: string
    // 0 quando a opção não muda o preço
    price: number
}

export interface PublicQuote {
    items: {
        productId: string
        name: string
        image: string
        unit: string
        // o produto, sem as opções
        basePrice: number
        options: (PublicItemOption & { id: string })[]
        // uma unidade, já com as opções
        price: number
        quantity: number
        total: number
    }[]
    subtotal: number
    deliveryFee: number
    // taxa de serviço da plataforma, incluída no total
    platformFee: number
    total: number
    // frete grátis quando o subtotal passa deste valor; null: a loja não dá frete grátis
    freeDeliveryAbove: number | null
    store: PublicOrderStore
}

// a loja que vende e entrega
export interface PublicOrderStore {
    id: string
    slug: string
    name: string
}

// no pedido, a loja traz também o contato e onde o entregador retira
export interface PublicOrderStoreDetails extends PublicOrderStore {
    // '' quando a loja não informou
    phone: string
    // null enquanto a loja não cadastrou o endereço
    pickupAddress: string | null
}

export interface PublicOrderItem {
    // nulo se o produto deixou de existir
    productId: string | null
    name: string
    image: string
    unit: string
    // uma unidade, já com as opções
    price: number
    // adicionais escolhidos; vazio nos itens sem adicionais
    options: PublicItemOption[]
    quantity: number
    total: number
}

export interface PublicOrderEvent {
    status: OrderStatus
    // quem fez a mudança: cliente, loja ou entregador; null quando foi automática
    actorRole: UserRole | null
    note: string
    createdAt: Date
}

// Pagamento online (Pix ou cartão), só nesses pedidos
export interface PublicPayment {
    status: PaymentStatus
    // motivo da recusa, em português; null fora da recusa
    message: string | null
    // Pix: depois disso o pedido é cancelado
    expiresAt: Date | null
    refundedAt: Date | null
    // QR Code do Pix: só para o dono, enquanto espera o pagamento
    pix: { qrCode: string; qrCodeBase64: string | null; ticketUrl: string | null } | null
}

export interface PublicOrder {
    id: string
    store: PublicOrderStoreDetails
    status: OrderStatus
    paymentMethod: PaymentMethod
    // "troco para", em dinheiro
    changeFor: number | null
    subtotal: number
    deliveryFee: number
    // taxa de serviço da plataforma, incluída no total; 0 nos pedidos de antes dela
    platformFee: number
    total: number
    paidAt: Date | null
    payment: PublicPayment | null
    items: PublicOrderItem[]
    shippingAddress: {
        label: string
        address: string
        city: string
        state: string
        zip: string
        lat: number | null
        lng: number | null
    }
    // o e-mail só aparece para o dono e para a loja
    customer: { id: string; name: string; phone: string; email: string | null }
    deliveryPartner: { id: string; name: string; phone: string; vehicleType: string } | null
    // só para o dono, enquanto o pedido não termina
    deliveryCode: string | null
    // última posição do entregador, só enquanto o pedido sai para entrega
    partnerLocation: { lat: number; lng: number; updatedAt: Date } | null
    statusHistory: PublicOrderEvent[]
    createdAt: Date
    updatedAt: Date
}

// Faturamento no painel: pedidos entregues, do período mais antigo ao atual
export interface PublicRevenue {
    groupBy: RevenueGrouping
    // soma de todos os períodos, em reais: a parte da loja (produtos e entrega)
    total: number
    // taxa de serviço da plataforma, fora do total
    platformFee: number
    orders: number
    // start e end: AAAA-MM-DD, os dois inclusive
    periods: { start: string; end: string; total: number; platformFee: number; orders: number }[]
}

// Taxas da plataforma num mês, somadas por loja (só para o ADMIN)
export interface PublicFeeReport {
    // AAAA-MM
    month: string
    // somas de todas as lojas, em reais; total é a parte delas, sem a taxa
    total: number
    platformFee: number
    // parte da taxa que já caiu na conta da plataforma, dos pedidos pagos online;
    // o resto está com as lojas, que receberam na entrega
    onlineFee: number
    orders: number
    stores: (PublicOrderStore & { total: number; platformFee: number; onlineFee: number; orders: number })[]
}

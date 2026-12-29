import type { LucideIcon } from 'lucide-react'

// --- Usuário e sessão: mesmo formato que a API devolve (PublicUser do server) ---

// LOJISTA: dono ou atendente de uma loja; ADMIN: a plataforma (todas as lojas)
export type UserRole = 'ADMIN' | 'CLIENTE' | 'ENTREGADOR' | 'LOJISTA'

// bike é a moto; bicycle, a bicicleta (sem CNH nem placa)
export type VehicleType = 'bicycle' | 'bike' | 'scooter' | 'car'

// análise do cadastro do entregador pela loja
export type PartnerStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface DeliveryProfile {
    id: string
    // a loja para a qual entrega
    storeId: string
    vehicleType: VehicleType
    isAvailable: boolean
    status: PartnerStatus
    // motivo da recusa ("" nas outras situações)
    statusReason: string
    statusChangedAt: string | null
    // Sem pontuação. cpf null: cadastrado antes de o app pedir os documentos;
    // cnh e plate também são null em quem entrega de bicicleta.
    cpf: string | null
    cnh: string | null
    plate: string | null
}

export interface User {
    id: string
    name: string
    email: string
    role: UserRole
    isActive: boolean
    phone: string
    avatar: string
    lastLoginAt: string | null
    createdAt: string
    updatedAt: string
    deliveryPartner: DeliveryProfile | null
    // só do LOJISTA: a loja que ele administra
    storeManager: { storeId: string } | null
}

export interface AuthSession {
    user: User
    accessToken: string
    tokenType: 'Bearer'
    expiresIn: number
}

export interface Paginated<T> {
    items: T[]
    total: number
    page: number
    limit: number
}

// --- Endereços: mesmo formato que a API devolve (PublicAddress do server) ---

export interface Address {
    id: string
    label: string
    address: string
    city: string
    // sigla da UF: MG
    state: string
    // só os 8 dígitos; formatZip mostra 39800-000
    zip: string
    isDefault: boolean
    // o ponto confirmado no mapa do formulário: obrigatório nos endereços novos
    // e editados; os antigos podem estar sem e são confirmados antes do pedido
    lat: number | null
    lng: number | null
    createdAt: string
    updatedAt: string
}

// campos que o formulário de endereço envia
export interface AddressInput {
    label: string
    address: string
    city: string
    state: string
    zip: string
    isDefault: boolean
    // as duas juntas, ou null nas duas
    lat: number | null
    lng: number | null
}

export interface GeoPoint {
    lat: number
    lng: number
}

// --- Mapas: /api/geo, /api/store e /api/orders/:id/route ---

// O que o CEP diz. Em cidade de CEP único (Mucuri, 45930-000) só vêm a cidade e
// o estado: rua e bairro ficam vazios
export interface CepInfo {
    zip: string
    street: string
    district: string
    city: string
    state: string
}

// uma sugestão da busca de endereço (OpenStreetMap), perto da loja
export interface PlaceSuggestion extends GeoPoint {
    label: string
    street: string
    // só quando o mapa conhece a casa
    number: string
    district: string
    city: string
    state: string
    // 8 dígitos, ou vazio
    zip: string
}

// endereço fixo da loja: de onde saem as rotas
export interface StoreLocation extends GeoPoint {
    address: string
    city: string
    state: string
    zip: string
}

// --- Lojas: /api/stores (painel) ---

// PENDING: esperando a aprovação da plataforma; ACTIVE: na vitrine;
// SUSPENDED: tirada da vitrine
export type StoreStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REJECTED'

// a loja como o painel vê (ADMIN e o lojista dela); valores em reais
export interface PanelStore {
    id: string
    // pedaço do link da loja
    slug: string
    name: string
    // slug de categoriesData
    category: string
    description: string
    phone: string
    logo: string
    status: StoreStatus
    // motivo da recusa ou da suspensão ('' nas outras situações)
    statusReason: string
    // última decisão da plataforma; null enquanto a inscrição espera
    statusChangedAt: string | null
    // aberta agora: fechada não recebe pedidos
    isOpen: boolean
    // null enquanto o endereço não foi cadastrado
    location: StoreLocation | null
    deliveryFee: number
    // null: a entrega nunca é grátis
    freeDeliveryAbove: number | null
    minOrder: number
    createdAt: string
    updatedAt: string
}

// na lista do ADMIN: o que ele confere antes de aprovar
export interface AdminStore extends PanelStore {
    checklist: {
        // produtos à venda (ativos)
        activeProducts: number
        // entregadores com a conta ativa
        deliveryPartners: number
    }
}

export interface OrderRoute {
    // a rota parte da loja até o entregador sair; depois, da posição dele
    from: 'store' | 'partner'
    distanceMeters: number
    durationSeconds: number
    // [lat, lng] na ordem do caminho
    path: [number, number][]
}

export interface PartnerLocation extends GeoPoint {
    updatedAt: string
}

export type CheckoutStep = 'address' | 'payment' | 'review'

// --- Pedidos: mesmo formato que a API devolve (PublicOrder do server). Valores em reais. ---

export type OrderStatus =
    // pagamento online ainda não aprovado: a loja não vê o pedido
    | 'AWAITING_PAYMENT'
    | 'PENDING'
    | 'CONFIRMED'
    | 'ASSIGNED'
    | 'PACKED'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'CANCELLED'

// na entrega (dinheiro, maquininha) ou online, pelo Mercado Pago (Pix, cartão de crédito)
export type PaymentMethod = 'CASH' | 'CARD_ON_DELIVERY' | 'PIX' | 'CARD_ONLINE'

// Cobrança online do pedido (Mercado Pago)
export type PaymentStatus =
    | 'PENDING'
    | 'APPROVED'
    | 'REJECTED'
    | 'EXPIRED'
    | 'CANCELLED'
    | 'REFUNDED'
    // estorno que falhou: a loja tenta de novo
    | 'REFUND_FAILED'

export interface OrderPayment {
    status: PaymentStatus
    // motivo da recusa do cartão, em português
    message: string | null
    // prazo do Pix
    expiresAt: string | null
    refundedAt: string | null
    // QR Code do Pix: só para o cliente, enquanto não paga
    pix: {
        qrCode: string
        qrCodeBase64: string | null
        ticketUrl: string | null
    } | null
}

// GET /payments/config: o que o checkout pode oferecer nos pedidos de uma loja
export interface PaymentConfig {
    enabled: boolean
    // chave pública do Mercado Pago, para o formulário de cartão
    publicKey: string | null
    pixExpirationMinutes: number
    cardMaxInstallments: number
}

// Conta do Mercado Pago em que a loja recebe os pagamentos online
export interface PaymentAccount {
    // a plataforma já tem o Mercado Pago ligado
    available: boolean
    // null: nenhuma conta conectada; RECONNECT: o Mercado Pago pede nova autorização
    status: 'CONNECTED' | 'RECONNECT' | null
    accountNumber: string | null
    connectedAt: string | null
}

export interface PaymentDetails {
    method: PaymentMethod | null
    // "troco para", como o cliente digitou ("100" ou "100,50"); vazio sem troco
    changeFor: string
}

// Cotação do carrinho com os preços atuais do catálogo (POST /orders/quote)
export interface QuoteItem {
    productId: string
    name: string
    image: string
    unit: string
    // preço do produto, sem os adicionais
    basePrice: number
    options: ChosenOption[]
    // preço de uma unidade, já com os adicionais
    price: number
    quantity: number
    total: number
}

export interface Quote {
    items: QuoteItem[]
    subtotal: number
    deliveryFee: number
    // taxa de serviço da plataforma, incluída no total
    platformFee: number
    total: number
    // entrega grátis quando o subtotal passa deste valor; null: a loja não dá
    freeDeliveryAbove: number | null
    store: { id: string; slug: string; name: string }
}

// A loja como o cliente vê na vitrine (GET /api/showcase/stores). Valores em reais.
export interface ShowcaseStore {
    id: string
    // pedaço do link: /lojas/:slug
    slug: string
    name: string
    description: string
    phone: string
    logo: string
    // fechada: dá para ver o cardápio, mas não para pedir
    isOpen: boolean
    deliveryFee: number
    // null: a entrega nunca é grátis
    freeDeliveryAbove: number | null
    minOrder: number
    // null enquanto a loja não cadastrou o endereço
    address: { address: string; city: string; state: string } | null
}

// a loja, como vem em cada produto
export interface ProductStore {
    id: string
    slug: string
    name: string
    isOpen: boolean
}

// tipo de loja (restaurantes, lanchonetes, açaiterias)
export interface Category {
    slug: string
    name: string
    icon: LucideIcon
}

// --- Adicionais dos produtos (tamanho, complementos...) ---

export interface Option {
    id: string
    name: string
    // somado ao preço do produto; 0 quando não muda o valor
    price: number
    // em falta: aparece, mas não dá para escolher
    isAvailable: boolean
}

export interface OptionGroup {
    id: string
    name: string
    // 0: o grupo é opcional
    minChoices: number
    maxChoices: number
    // na ordem da loja
    options: Option[]
}

// no painel: o grupo é da loja e vale para os produtos marcados
export interface PanelOptionGroup extends OptionGroup {
    storeId: string
    productIds: string[]
}

// um adicional escolhido, como fica no item do pedido
export interface ItemOption {
    groupName: string
    name: string
    price: number
}

// no carrinho e na cotação: com o id, para pedir
export interface ChosenOption extends ItemOption {
    id: string
}

// Mesmo formato que a API devolve (PublicProduct do server). Preços em reais.
export interface Product {
    id: string
    // a loja dona do produto: o carrinho é de uma loja só
    storeId: string
    store: ProductStore
    name: string
    description: string
    price: number
    // preço "de", maior que price; null quando o produto não está em promoção
    originalPrice: number | null
    // desconto em %, calculado pela API a partir dos dois preços
    discount: number
    image: string
    // a da loja
    category: string
    unit: string
    // a loja liga e desliga; em falta, sai das listas e não entra em pedido
    isAvailable: boolean
    // false: oculto na loja, só o ADMIN vê
    isActive: boolean
    // adicionais, os grupos obrigatórios primeiro; vazio quando não há
    optionGroups: OptionGroup[]
    // média das avaliações dos clientes; 0 enquanto não há nenhuma
    rating: number
    reviewCount: number
    createdAt: string
    updatedAt: string
}

// --- Faturamento no painel ---

export type RevenueGrouping = 'day' | 'week' | 'month'

export interface RevenuePeriod {
    // primeiro e último dia (AAAA-MM-DD, horário de Brasília), os dois inclusive
    start: string
    end: string
    // pedidos entregues no período: a parte da loja (produtos e entrega)
    total: number
    // taxa de serviço da plataforma, fora do total
    platformFee: number
    orders: number
}

export interface Revenue {
    groupBy: RevenueGrouping
    // soma de todos os períodos
    total: number
    platformFee: number
    orders: number
    // do mais antigo ao atual
    periods: RevenuePeriod[]
}

// Taxas da plataforma nos pedidos entregues num mês, por loja (só o ADMIN)
export interface FeeReport {
    // AAAA-MM
    month: string
    // somas de todas as lojas; total é a parte delas, sem a taxa
    total: number
    platformFee: number
    // a parte que já caiu na conta da plataforma, nos pagamentos online
    onlineFee: number
    orders: number
    stores: {
        id: string
        slug: string
        name: string
        total: number
        platformFee: number
        onlineFee: number
        orders: number
    }[]
}

// --- Avaliações dos produtos ---

export interface ReviewReply {
    text: string
    at: string
}

// Na página do produto: o nome vem só com a inicial do sobrenome ("Ana S.")
export interface Review {
    id: string
    author: string
    // de 1 a 5
    rating: number
    // '' quando o cliente deu só a nota
    comment: string
    // a resposta da loja; null enquanto ela não responde
    reply: ReviewReply | null
    createdAt: string
}

export interface RatingSummary {
    // 0 quando não há avaliação
    average: number
    count: number
}

export interface ProductReviews extends Paginated<Review> {
    // do produto todo, não só da página; stars vai da nota 5 para a 1
    summary: RatingSummary & { stars: { rating: number; count: number }[] }
    // a nota da loja: média de todos os produtos dela
    store: RatingSummary
}

// A avaliação do próprio cliente
export interface OwnReview {
    productId: string
    productName: string
    rating: number
    comment: string
    reply: ReviewReply | null
    // ocultada pela plataforma: não aparece no produto nem conta na média
    hidden: boolean
    createdAt: string
}

export interface ReviewInput {
    rating: number
    comment: string
}

// No painel da loja
export interface PanelReview extends Review {
    product: { id: string; name: string; image: string }
    hidden: boolean
}

// O mesmo produto pode aparecer mais de uma vez, com adicionais diferentes
export interface CartItem {
    product: Product
    // na ordem do produto; vazio quando não escolheu nenhum
    options: ChosenOption[]
    quantity: number
}

// Item do pedido: nome, imagem e preço copiados na hora da compra
export interface OrderItem {
    // nulo se o produto deixou de existir
    productId: string | null
    name: string
    image: string
    unit: string
    // adicionais escolhidos, copiados na hora da compra
    options: ItemOption[]
    // preço de uma unidade, já com os adicionais
    price: number
    quantity: number
    total: number
}

// Uma mudança de etapa, para a linha do tempo
export interface OrderEvent {
    status: OrderStatus
    // quem mudou: cliente, loja ou entregador; null quando foi o pagamento online
    actorRole: UserRole | null
    note: string
    createdAt: string
}

// a loja no pedido
export interface OrderStore {
    id: string
    slug: string
    name: string
    // '' quando a loja não informou
    phone: string
    // null enquanto a loja não cadastrou o endereço
    pickupAddress: string | null
}

export interface Order {
    id: string
    status: OrderStatus
    paymentMethod: PaymentMethod
    // "troco para", em dinheiro
    changeFor: number | null
    subtotal: number
    deliveryFee: number
    // taxa de serviço da plataforma, incluída no total; 0 nos pedidos de antes dela
    platformFee: number
    total: number
    // na entrega: preenchido quando o pedido é entregue; online: quando o pagamento é aprovado
    paidAt: string | null
    // cobrança online; null nos pagamentos na entrega
    payment: OrderPayment | null
    items: OrderItem[]
    // cópia do endereço na hora do pedido
    shippingAddress: Omit<
        Address,
        'id' | 'isDefault' | 'createdAt' | 'updatedAt'
    >
    // a loja que vende e entrega
    // a loja que vende: o contato do cliente e onde o entregador retira
    store: OrderStore
    // o e-mail só vem para o próprio cliente e para a plataforma (ADMIN)
    customer: { id: string; name: string; phone: string; email: string | null }
    // id é o do usuário entregador
    deliveryPartner: {
        id: string
        name: string
        phone: string
        vehicleType: VehicleType
    } | null
    // só para o cliente, enquanto o pedido não termina
    deliveryCode: string | null
    // última posição do entregador, só enquanto o pedido sai para entrega
    partnerLocation: PartnerLocation | null
    statusHistory: OrderEvent[]
    createdAt: string
    updatedAt: string
}

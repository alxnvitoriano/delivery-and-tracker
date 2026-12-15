// --- Usuário e sessão: mesmo formato que a API devolve (PublicUser do server) ---

export type UserRole = 'ADMIN' | 'CLIENTE' | 'ENTREGADOR'

export type VehicleType = 'bike' | 'scooter' | 'car'

export interface DeliveryProfile {
    id: string
    vehicleType: VehicleType
    isAvailable: boolean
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
    // marcadas pelo GPS do aparelho no formulário (opcional); sem elas, o mapa
    // da entrega não mostra o destino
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

export interface PartnerLocation extends GeoPoint {
    updatedAt: string
}

export type CheckoutStep = 'address' | 'payment' | 'review'

// --- Pedidos: mesmo formato que a API devolve (PublicOrder do server). Valores em reais. ---

export type OrderStatus =
    | 'PENDING'
    | 'CONFIRMED'
    | 'ASSIGNED'
    | 'PACKED'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'CANCELLED'

// por enquanto, só pagamento na entrega
export type PaymentMethod = 'CASH' | 'CARD_ON_DELIVERY'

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
    price: number
    quantity: number
    total: number
    stock: number
}

export interface Quote {
    items: QuoteItem[]
    subtotal: number
    deliveryFee: number
    total: number
    // entrega grátis quando o subtotal passa deste valor
    freeDeliveryAbove: number
}

export interface Category {
    slug: string;
    name: string;
    image: string;
}

// Mesmo formato que a API devolve (PublicProduct do server). Preços em reais.
export interface Product {
    id: string
    name: string
    description: string
    price: number
    // preço "de", maior que price; null quando o produto não está em promoção
    originalPrice: number | null
    // desconto em %, calculado pela API a partir dos dois preços
    discount: number
    image: string
    category: string
    unit: string
    stock: number
    isOrganic: boolean
    // false: oculto na loja, só o ADMIN vê
    isActive: boolean
    rating: number
    reviewCount: number
    createdAt: string
    updatedAt: string
}

export interface CartItem {
    product: Product;
    quantity: number;
}

// Item do pedido: nome, imagem e preço copiados na hora da compra
export interface OrderItem {
    // nulo se o produto deixou de existir
    productId: string | null
    name: string
    image: string
    unit: string
    price: number
    quantity: number
    total: number
}

// Uma mudança de etapa, para a linha do tempo
export interface OrderEvent {
    status: OrderStatus
    // quem mudou: cliente, loja ou entregador
    actorRole: UserRole
    note: string
    createdAt: string
}

export interface Order {
    id: string
    status: OrderStatus
    paymentMethod: PaymentMethod
    // "troco para", em dinheiro
    changeFor: number | null
    subtotal: number
    deliveryFee: number
    total: number
    // pagamento na entrega: preenchido quando o pedido é entregue
    paidAt: string | null
    items: OrderItem[]
    // cópia do endereço na hora do pedido
    shippingAddress: Omit<Address, 'id' | 'isDefault' | 'createdAt' | 'updatedAt'>
    // o e-mail só vem para o próprio cliente e para a loja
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

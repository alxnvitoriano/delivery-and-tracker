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

export interface Address {
    _id: string;
    label: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    isDefault: boolean;
    lat: number;
    lng: number;
}

export type AddressFormData = Pick<
    Address,
    'label' | 'address' | 'city' | 'state' | 'zip' | 'isDefault'
>

export type CheckoutStep = 'address' | 'payment' | 'review'

export type PaymentMethod = 'pix' | 'credit_card' | 'card_on_delivery' | 'cash'

export interface CardDetails {
    number: string
    holder: string
    expiry: string
    cvv: string
}

export interface PaymentDetails {
    method: PaymentMethod | null
    card: CardDetails
    changeFor: string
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

export interface OrderItem {
    product: string;
    name: string;
    image: string;
    price: number;
    quantity: number;
    unit: string;
}

export interface DeliveryPartner {
    _id: string;
    name: string;
    email: string;
    phone: string;
    avatar: string;
    vehicleType: "bike" | "scooter" | "car";
    isActive: boolean;
    createdAt: string;
}

export interface Order {
    _id: string;
    user: string | { _id: string; name: string; email: string; phone?: string };
    items: OrderItem[];
    shippingAddress: Omit<Address, "_id" | "isDefault">;
    paymentMethod: string;
    subtotal: number;
    deliveryFee: number;
    tax: number;
    total: number;
    status: string;
    statusHistory: { status: string; timestamp: string; note: string }[];
    deliveryPartner: DeliveryPartner | null;
    deliveryOtp: string;
    isPaid: boolean;
    createdAt: string;
}

export interface AdminStats {
    totalOrders: number;
    totalUsers: number;
    totalProducts: number;
    outOfStock: number;
    totalPartners: number;
    recentOrders: Order[];
}

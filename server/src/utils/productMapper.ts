import type { Product } from '../generated/prisma/client.js'
import type { PublicProduct } from '../types/product.js'

const toReais = (cents: number): number => cents / 100

export const discountPercent = (priceCents: number, originalPriceCents: number | null): number =>
    originalPriceCents ? Math.round((1 - priceCents / originalPriceCents) * 100) : 0

// O banco guarda centavos e o texto de busca; a resposta usa reais e não expõe searchText
export const toPublicProduct = (product: Product): PublicProduct => ({
    id: product.id,
    storeId: product.storeId,
    name: product.name,
    description: product.description,
    price: toReais(product.priceCents),
    originalPrice: product.originalPriceCents === null ? null : toReais(product.originalPriceCents),
    discount: discountPercent(product.priceCents, product.originalPriceCents),
    image: product.image,
    category: product.category,
    unit: product.unit,
    stock: product.stock,
    isOrganic: product.isOrganic,
    isActive: product.isActive,
    rating: product.rating,
    reviewCount: product.reviewCount,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
})

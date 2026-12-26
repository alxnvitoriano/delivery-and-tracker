import type { OptionGroupDetails } from '../repositories/OptionGroupRepository.js'
import type { ProductOptionGroup } from '../repositories/ProductRepository.js'
import type { PanelOptionGroup, ProductWithStore, PublicOptionGroup, PublicProduct } from '../types/product.js'

const toReais = (cents: number): number => cents / 100

export const discountPercent = (priceCents: number, originalPriceCents: number | null): number =>
    originalPriceCents ? Math.round((1 - priceCents / originalPriceCents) * 100) : 0

const toPublicOptionGroup = (group: ProductOptionGroup): PublicOptionGroup => ({
    id: group.id,
    name: group.name,
    minChoices: group.minChoices,
    maxChoices: group.maxChoices,
    options: group.options.map((option) => ({
        id: option.id,
        name: option.name,
        price: toReais(option.priceCents),
        isAvailable: option.isAvailable,
    })),
})

export const toPanelOptionGroup = (group: OptionGroupDetails): PanelOptionGroup => ({
    ...toPublicOptionGroup(group),
    storeId: group.storeId,
    productIds: group.products.map((product) => product.id),
})

// O banco guarda centavos e o texto de busca; a resposta usa reais e não expõe searchText
export const toPublicProduct = ({ product, store }: ProductWithStore): PublicProduct => ({
    id: product.id,
    storeId: product.storeId,
    store: { id: store.id, slug: store.slug, name: store.name, isOpen: store.isOpen },
    name: product.name,
    description: product.description,
    price: toReais(product.priceCents),
    originalPrice: product.originalPriceCents === null ? null : toReais(product.originalPriceCents),
    discount: discountPercent(product.priceCents, product.originalPriceCents),
    image: product.image,
    category: store.category,
    unit: product.unit,
    isAvailable: product.isAvailable,
    isOrganic: product.isOrganic,
    isActive: product.isActive,
    rating: product.rating,
    reviewCount: product.reviewCount,
    optionGroups: product.optionGroups.map(toPublicOptionGroup),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
})

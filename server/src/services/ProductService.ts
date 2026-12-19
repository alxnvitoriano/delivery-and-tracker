import { StoreStatus } from '../enums/StoreStatus.js'
import { UserRole } from '../enums/UserRole.js'
import { Errors } from '../errors/AppError.js'
import type { Product } from '../generated/prisma/client.js'
import type { ProductRepository, ProductUpdate } from '../repositories/ProductRepository.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { AuthUser } from '../types/auth.js'
import type { ProductPage } from '../types/product.js'
import { buildSearchText, categoriesMatching } from '../utils/search.js'
import {
    ORIGINAL_PRICE_MESSAGE,
    type CreateProductInput,
    type ListProductsQuery,
    type UpdateProductInput,
} from '../validators/product.validator.js'

const NOT_FOUND_MESSAGE = 'Produto não encontrado.'

// viewer: quem faz a requisição; ausente nas rotas públicas sem login.
// A vitrine mostra só produtos ativos de lojas ativas; o ADMIN vê todos.
export class ProductService {
    constructor(
        private readonly products: ProductRepository,
        private readonly stores: StoreRepository
    ) {}

    async list({ page, limit, searchTerms, ...filter }: ListProductsQuery, viewer?: AuthUser): Promise<ProductPage> {
        if (filter.includeHidden) {
            if (!viewer) throw Errors.unauthenticated()
            if (viewer.role !== UserRole.ADMIN) throw Errors.forbidden()
        }
        const { items, total } = await this.products.list({
            ...filter,
            // cada palavra vale também pelo nome da categoria: "bebidas" acha os sucos
            searchTerms: searchTerms.map((text) => ({ text, categories: categoriesMatching(text) })),
            skip: (page - 1) * limit,
            take: limit,
        })
        return { items, total, page, limit }
    }

    // produto oculto, ou de loja fora da vitrine, só aparece para ADMIN;
    // para os demais ele não existe
    async getById(id: string, viewer?: AuthUser): Promise<Product> {
        const product = await this.products.findById(id)
        if (!product) throw Errors.notFound(NOT_FOUND_MESSAGE)
        if (viewer?.role === UserRole.ADMIN) return product
        const store = product.isActive ? await this.stores.findById(product.storeId) : null
        if (store?.status !== StoreStatus.ACTIVE) throw Errors.notFound(NOT_FOUND_MESSAGE)
        return product
    }

    // sem loja informada, vai para a loja principal (transição até o painel do lojista)
    async create({ storeId, ...input }: CreateProductInput): Promise<Product> {
        const store = storeId ? await this.stores.findById(storeId) : await this.stores.findPrimary()
        if (!store) throw Errors.validation({ storeId: 'Loja não encontrada.' })
        return this.products.create({
            ...input,
            storeId: store.id,
            searchText: buildSearchText(input.name, input.description),
        })
    }

    // Atualização parcial: o preço "de" é conferido contra o resultado final,
    // juntando o que veio com o que já está salvo.
    async update(id: string, input: UpdateProductInput): Promise<Product> {
        const current = await this.products.findById(id)
        if (!current) throw Errors.notFound(NOT_FOUND_MESSAGE)

        const priceCents = input.priceCents ?? current.priceCents
        const originalPriceCents =
            input.originalPriceCents === undefined ? current.originalPriceCents : input.originalPriceCents
        if (originalPriceCents !== null && originalPriceCents <= priceCents) {
            throw Errors.validation({ originalPrice: ORIGINAL_PRICE_MESSAGE })
        }

        const data: ProductUpdate = { ...input }
        if (input.name !== undefined || input.description !== undefined) {
            data.searchText = buildSearchText(input.name ?? current.name, input.description ?? current.description)
        }
        return this.products.update(id, data)
    }
}

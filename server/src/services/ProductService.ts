import { StoreStatus } from '../enums/StoreStatus.js'
import { UserRole } from '../enums/UserRole.js'
import { Errors } from '../errors/AppError.js'
import type { OptionGroupRepository } from '../repositories/OptionGroupRepository.js'
import type { ProductDetails, ProductRepository, ProductUpdate } from '../repositories/ProductRepository.js'
import type { StoreRepository } from '../repositories/StoreRepository.js'
import type { AuthUser } from '../types/auth.js'
import type { ProductPage, ProductWithStore } from '../types/product.js'
import { managesStore, panelStoreScope } from '../utils/storeAccess.js'
import { buildSearchText, categoriesMatching } from '../utils/search.js'
import {
    ORIGINAL_PRICE_MESSAGE,
    type CreateProductInput,
    type ListProductsQuery,
    type UpdateProductInput,
} from '../validators/product.validator.js'

const NOT_FOUND_MESSAGE = 'Produto não encontrado.'

// viewer: quem faz a requisição; ausente nas rotas públicas sem login.
// A vitrine mostra só produtos ativos de lojas ativas. No painel, o ADMIN vê e
// edita os de qualquer loja; o LOJISTA, só os da loja dele.
export class ProductService {
    constructor(
        private readonly products: ProductRepository,
        private readonly stores: StoreRepository,
        private readonly optionGroups: OptionGroupRepository
    ) {}

    async list({ page, limit, searchTerms, ...filter }: ListProductsQuery, viewer?: AuthUser): Promise<ProductPage> {
        let { storeId } = filter
        if (filter.includeHidden) {
            if (!viewer) throw Errors.unauthenticated()
            if (viewer.role !== UserRole.ADMIN && viewer.role !== UserRole.LOJISTA) throw Errors.forbidden()
            // o lojista só enxerga os ocultos da própria loja
            storeId = panelStoreScope(viewer, storeId)
        }
        const { items, total } = await this.products.list({
            ...filter,
            storeId,
            // cada palavra vale também pela categoria da loja: "lanche" acha o cardápio das lanchonetes
            searchTerms: searchTerms.map((text) => ({ text, categories: categoriesMatching(text) })),
            skip: (page - 1) * limit,
            take: limit,
        })
        return { items: await this.withStores(items), total, page, limit }
    }

    // produto oculto, ou de loja fora da vitrine, só aparece para quem cuida
    // da loja dele; para os demais ele não existe
    async getById(id: string, viewer?: AuthUser): Promise<ProductWithStore> {
        const product = await this.products.findById(id)
        if (!product) throw Errors.notFound(NOT_FOUND_MESSAGE)
        const store = await this.stores.findById(product.storeId)
        if (!store) throw Errors.notFound(NOT_FOUND_MESSAGE)
        if (managesStore(viewer, product.storeId)) return { product, store }
        if (!product.isActive || store.status !== StoreStatus.ACTIVE) throw Errors.notFound(NOT_FOUND_MESSAGE)
        return { product, store }
    }

    // LOJISTA: sempre na loja dele. ADMIN: na loja informada ou, sem ela, na
    // loja principal.
    async create({ storeId, ...input }: CreateProductInput, viewer: AuthUser): Promise<ProductWithStore> {
        const scoped = panelStoreScope(viewer, storeId)
        const store = scoped ? await this.stores.findById(scoped) : await this.stores.findPrimary()
        if (!store) throw Errors.validation({ storeId: 'Loja não encontrada.' })
        await this.assertOptionGroups(input.optionGroupIds, store.id)
        const product = await this.products.create({
            ...input,
            storeId: store.id,
            searchText: buildSearchText(input.name, input.description),
        })
        return { product, store }
    }

    // Atualização parcial: o preço "de" é conferido contra o resultado final,
    // juntando o que veio com o que já está salvo.
    async update(id: string, input: UpdateProductInput, viewer: AuthUser): Promise<ProductWithStore> {
        const current = await this.products.findById(id)
        if (!current || !managesStore(viewer, current.storeId)) throw Errors.notFound(NOT_FOUND_MESSAGE)

        const priceCents = input.priceCents ?? current.priceCents
        const originalPriceCents =
            input.originalPriceCents === undefined ? current.originalPriceCents : input.originalPriceCents
        if (originalPriceCents !== null && originalPriceCents <= priceCents) {
            throw Errors.validation({ originalPrice: ORIGINAL_PRICE_MESSAGE })
        }

        await this.assertOptionGroups(input.optionGroupIds, current.storeId)

        const data: ProductUpdate = { ...input }
        if (input.name !== undefined || input.description !== undefined) {
            data.searchText = buildSearchText(input.name ?? current.name, input.description ?? current.description)
        }
        const [product] = await this.withStores([await this.products.update(id, data)])
        if (!product) throw Errors.notFound(NOT_FOUND_MESSAGE)
        return product
    }

    // o produto só usa grupos de adicionais da loja dele
    private async assertOptionGroups(ids: string[] = [], storeId: string): Promise<void> {
        if (ids.length === 0) return
        const own = new Set((await this.optionGroups.listByStore(storeId)).map((group) => group.id))
        if (ids.some((id) => !own.has(id))) {
            throw Errors.validation({ optionGroupIds: 'Grupo de adicionais não encontrado.' })
        }
    }

    // junta a loja de cada produto (uma consulta para a página toda)
    private async withStores(products: ProductDetails[]): Promise<ProductWithStore[]> {
        const ids = [...new Set(products.map((product) => product.storeId))]
        const stores = new Map((await this.stores.findManyByIds(ids)).map((store) => [store.id, store]))
        return products.flatMap((product) => {
            const store = stores.get(product.storeId)
            return store ? [{ product, store }] : []
        })
    }
}

import { StoreStatus } from '../enums/StoreStatus.js'
import { Errors } from '../errors/AppError.js'
import type { Store } from '../generated/prisma/client.js'
import type { StoreLocationData, StoreRepository } from '../repositories/StoreRepository.js'
import type { AuthUser } from '../types/auth.js'
import { normalizeSearchText } from '../utils/search.js'
import { managesStore, STORE_NOT_FOUND_MESSAGE } from '../utils/storeAccess.js'
import type { NewStoreInput, StoreSettingsInput } from '../validators/store.validator.js'

// o CHECK do banco aceita até 60; sobra espaço para o sufixo "-2", "-3"...
const SLUG_BASE_MAX = 50
const SLUG_ATTEMPTS = 50

// Lojas do painel. O ADMIN da plataforma cria lojas e cuida de qualquer uma;
// o LOJISTA só lê e edita a dele. A situação na vitrine (PENDING, ACTIVE,
// SUSPENDED) não muda por aqui: é a aprovação da plataforma.
export class StoreService {
    constructor(private readonly stores: StoreRepository) {}

    // ADMIN: todas, para escolher no painel
    list(): Promise<Store[]> {
        return this.stores.list()
    }

    // ADMIN: loja nova, fechada e fora da vitrine (PENDING) até a aprovação.
    // O link (slug) sai do nome e não muda quando o nome mudar.
    async create(input: NewStoreInput): Promise<Store> {
        return this.stores.create({
            ...input,
            slug: await this.freeSlug(input.name),
            status: StoreStatus.PENDING,
            isOpen: false,
        })
    }

    // loja de outra pessoa responde como inexistente
    async getForPanel(id: string, viewer: AuthUser): Promise<Store> {
        const store = await this.stores.findById(id)
        if (!store || !managesStore(viewer, store.id)) throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
        return store
    }

    async update(id: string, input: StoreSettingsInput, viewer: AuthUser): Promise<Store> {
        await this.getForPanel(id, viewer)
        return this.stores.update(id, input)
    }

    async updateLocation(id: string, data: StoreLocationData, viewer: AuthUser): Promise<Store> {
        await this.getForPanel(id, viewer)
        return this.stores.updateLocation(id, data)
    }

    // transição: o mapa dos pedidos antigos e a busca de ruas usam a loja principal
    getPrimary(): Promise<Store | null> {
        return this.stores.findPrimary()
    }

    private async freeSlug(name: string): Promise<string> {
        const base = toSlug(name)
        for (let attempt = 1; attempt <= SLUG_ATTEMPTS; attempt++) {
            const candidate = attempt === 1 ? base : `${base}-${attempt}`
            if (!(await this.stores.findBySlug(candidate))) return candidate
        }
        throw Errors.invalidOperation('Já existem muitas lojas com esse nome. Escolha outro.')
    }
}

// "Pão & Cia Lanches!" vira "pao-cia-lanches"
export const toSlug = (name: string): string => {
    const slug = normalizeSearchText(name).slice(0, SLUG_BASE_MAX).trim().replace(/ +/g, '-')
    return slug === '' ? 'loja' : slug
}

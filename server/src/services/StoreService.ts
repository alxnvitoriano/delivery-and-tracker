import { StoreStatus } from '../enums/StoreStatus.js'
import { Errors } from '../errors/AppError.js'
import type { Store } from '../generated/prisma/client.js'
import {
    locationOf,
    type StoreChecklistCounts,
    type StoreLocationData,
    type StoreRepository,
} from '../repositories/StoreRepository.js'
import type { AuthUser } from '../types/auth.js'
import { systemClock, type Clock } from '../utils/clock.js'
import { normalizeSearchText } from '../utils/search.js'
import { managesStore, STORE_NOT_FOUND_MESSAGE } from '../utils/storeAccess.js'
import type { NewStoreInput, StoreSettingsInput, StoreStatusInput } from '../validators/store.validator.js'
import type { StoreDecision, StoreNotifier } from './StoreNotifier.js'

// o CHECK do banco aceita até 60; sobra espaço para o sufixo "-2", "-3"...
const SLUG_BASE_MAX = 50
const SLUG_ATTEMPTS = 50

// Decisões que a plataforma pode tomar a partir de cada situação. Aprovar e
// reativar levam a ACTIVE; recusar só vale para a inscrição que ainda espera.
const NEXT_STATUSES: Record<StoreStatus, readonly StoreStatus[]> = {
    [StoreStatus.PENDING]: [StoreStatus.ACTIVE, StoreStatus.REJECTED],
    [StoreStatus.ACTIVE]: [StoreStatus.SUSPENDED],
    [StoreStatus.SUSPENDED]: [StoreStatus.ACTIVE],
    [StoreStatus.REJECTED]: [StoreStatus.ACTIVE],
}

const STATUS_NAMES: Record<StoreStatus, string> = {
    [StoreStatus.PENDING]: 'aguardando aprovação',
    [StoreStatus.ACTIVE]: 'na vitrine',
    [StoreStatus.SUSPENDED]: 'suspensa',
    [StoreStatus.REJECTED]: 'recusada',
}

export interface StoreServiceDeps {
    stores: StoreRepository
    // avisa os lojistas das decisões da plataforma
    notifier?: StoreNotifier
    clock?: Clock
}

// Lojas do painel. O ADMIN da plataforma cria lojas, decide a situação de cada
// uma na vitrine e cuida de qualquer uma; o LOJISTA só lê e edita a dele.
export class StoreService {
    private readonly stores: StoreRepository

    constructor(private readonly deps: StoreServiceDeps) {
        this.stores = deps.stores
    }

    // ADMIN: todas, com o checklist da aprovação
    async list(): Promise<{ stores: Store[]; counts: Map<string, StoreChecklistCounts> }> {
        const [stores, counts] = await Promise.all([this.stores.list(), this.stores.checklistCounts()])
        return { stores, counts }
    }

    // ADMIN: loja nova, fechada e fora da vitrine (PENDING) até a aprovação.
    // O link (slug) sai do nome e não muda quando o nome mudar.
    async create(input: NewStoreInput): Promise<Store> {
        return this.stores.create({
            ...input,
            slug: await freeSlug(this.stores, input.name),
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

    // Vitrine (público): só as lojas aprovadas, as abertas primeiro e depois pelo
    // nome, em ordem de dicionário ("Água" antes de "Zebra")
    async showcase(): Promise<Store[]> {
        const stores = await this.stores.listByStatus(StoreStatus.ACTIVE)
        return stores.sort(
            (a, b) => Number(b.isOpen) - Number(a.isOpen) || a.name.localeCompare(b.name, 'pt-BR') || (a.id < b.id ? -1 : 1)
        )
    }

    // loja fora da vitrine responde como inexistente
    async showcaseBySlug(slug: string): Promise<Store> {
        const store = await this.stores.findBySlug(slug)
        if (store?.status !== StoreStatus.ACTIVE) throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
        return store
    }

    // Convite para entregadores: a loja do link. Vale também para a que ainda
    // espera a aprovação e está montando a equipe.
    async partnerInvite(slug: string): Promise<Store> {
        const store = await this.stores.findBySlug(slug)
        if (!store || !acceptsPartners(store)) throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
        return store
    }

    // transição: o mapa dos pedidos antigos e a busca de ruas usam a loja principal
    getPrimary(): Promise<Store | null> {
        return this.stores.findPrimary()
    }

    // só ADMIN (rota protegida): aprovar, recusar, suspender ou reativar. Para ir à
    // vitrine a loja precisa do endereço no mapa, de onde saem as rotas de entrega.
    async changeStatus(id: string, { status, reason }: StoreStatusInput): Promise<Store> {
        const store = await this.stores.findById(id)
        if (!store) throw Errors.notFound(STORE_NOT_FOUND_MESSAGE)
        if (store.status === status) {
            throw Errors.invalidOperation(`A loja já está ${STATUS_NAMES[status]}.`)
        }
        if (!NEXT_STATUSES[store.status].includes(status)) {
            throw Errors.invalidOperation(
                `Uma loja ${STATUS_NAMES[store.status]} não pode passar a ${STATUS_NAMES[status]}.`
            )
        }
        if (status === StoreStatus.ACTIVE && locationOf(store) === null) {
            throw Errors.invalidOperation('A loja ainda não tem o endereço no mapa: sem ele não há rota de entrega.')
        }

        const updated = await this.stores.setStatus(id, {
            status,
            statusReason: status === StoreStatus.ACTIVE ? '' : reason,
            statusChangedAt: (this.deps.clock ?? systemClock)(),
        })
        const decision: StoreDecision =
            status === StoreStatus.SUSPENDED
                ? 'suspended'
                : status === StoreStatus.REJECTED
                  ? 'rejected'
                  : store.status === StoreStatus.SUSPENDED
                    ? 'reactivated'
                    : 'approved'
        await this.deps.notifier?.decision(decision, updated, status === StoreStatus.ACTIVE ? null : reason)
        return updated
    }
}

// a loja recebe cadastros de entregadores: a recusada e a suspensa, não
export const acceptsPartners = ({ status }: Pick<Store, 'status'>): boolean =>
    status === StoreStatus.ACTIVE || status === StoreStatus.PENDING

// Link livre para uma loja nova: o nome em slug e, se já existir, "-2", "-3"...
export const freeSlug = async (stores: StoreRepository, name: string): Promise<string> => {
    const base = toSlug(name)
    for (let attempt = 1; attempt <= SLUG_ATTEMPTS; attempt++) {
        const candidate = attempt === 1 ? base : `${base}-${attempt}`
        if (!(await stores.findBySlug(candidate))) return candidate
    }
    throw Errors.invalidOperation('Já existem muitas lojas com esse nome. Escolha outro.')
}

// "Pão & Cia Lanches!" vira "pao-cia-lanches"
export const toSlug = (name: string): string => {
    const slug = normalizeSearchText(name).slice(0, SLUG_BASE_MAX).trim().replace(/ +/g, '-')
    return slug === '' ? 'loja' : slug
}

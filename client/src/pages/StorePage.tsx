import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
    HomeIcon,
    MapPinIcon,
    MessageCircleIcon,
    PhoneIcon,
    SearchIcon,
    Share2Icon,
} from 'lucide-react'
import type { Product, ShowcaseStore } from '../types'
import { categoriesData } from '../assets/assets'
import ProductCard from '../components/ProductCard'
import { OpenBadge, StoreLogo } from '../components/StoreCard'
import Loading from '../components/Loading'
import LoadError from '../components/LoadError'
import { useRemoteData } from '../hooks/useRemoteData'
import { ApiError, errorMessage } from '../services/api'
import { listProducts, MAX_PAGE_LIMIT } from '../services/products'
import { getShowcaseStore } from '../services/stores'
import { getCategoryName } from '../utils/categories'
import { normalizeText } from '../utils/search'
import { deliveryText, minOrderText } from '../utils/stores'

// O cardápio de uma lanchonete cabe em poucas páginas da API; o limite evita
// um laço sem fim se a contagem mudar no meio
const MAX_MENU_PAGES = 5

// todos os produtos à venda da loja, de A a Z
const loadMenu = async (storeId: string, signal: AbortSignal) => {
    const items: Product[] = []
    for (let page = 1; page <= MAX_MENU_PAGES; page++) {
        const result = await listProducts(
            { storeId, sort: 'name', page, limit: MAX_PAGE_LIMIT },
            signal
        )
        items.push(...result.items)
        if (items.length >= result.total || result.items.length === 0) break
    }
    return items
}

// a ordem das categorias é a da Home
const CATEGORY_ORDER = new Map(categoriesData.map((c, i) => [c.slug, i]))

const groupByCategory = (products: Product[]) => {
    const groups = new Map<string, Product[]>()
    for (const product of products) {
        const group = groups.get(product.category) ?? []
        group.push(product)
        groups.set(product.category, group)
    }
    return [...groups.entries()].sort(
        ([a], [b]) =>
            (CATEGORY_ORDER.get(a) ?? Infinity) -
            (CATEGORY_ORDER.get(b) ?? Infinity)
    )
}

const sectionId = (category: string) => `categoria-${category}`

const StorePage = () => {
    const { slug = '' } = useParams()
    const storeRequest = useRemoteData(`showcase-store|${slug}`, (signal) =>
        getShowcaseStore(slug, signal)
    )
    const store = storeRequest.data

    if (storeRequest.error !== undefined) {
        const missing =
            storeRequest.error instanceof ApiError &&
            storeRequest.error.status === 404
        return (
            <div className="mx-auto max-w-7xl px-4 py-16 text-center sm:px-6 lg:px-8">
                {missing ? (
                    <>
                        <p className="text-app-green text-lg font-semibold">
                            Loja não encontrada
                        </p>
                        <p className="text-app-text-light mt-1 mb-5 text-sm">
                            Ela pode ter saído da vitrine ou o link está errado.
                        </p>
                        <Link
                            to="/lojas"
                            className="text-app-orange font-semibold hover:underline"
                        >
                            Ver as lojas
                        </Link>
                    </>
                ) : (
                    <LoadError
                        title="Não foi possível carregar a loja"
                        message={errorMessage(storeRequest.error)}
                        onRetry={storeRequest.reload}
                    />
                )}
            </div>
        )
    }

    if (!store) return <Loading />
    return (
        <StoreMenu
            key={store.id}
            store={store}
        />
    )
}

function StoreHeader({ store }: { store: ShowcaseStore }) {
    const minOrder = minOrderText(store)
    return (
        <header className="flex flex-col gap-5 rounded-2xl bg-white p-6 sm:flex-row sm:items-center">
            <StoreLogo
                store={store}
                className="size-20"
            />
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-app-green text-2xl font-semibold">
                        {store.name}
                    </h1>
                    <OpenBadge isOpen={store.isOpen} />
                </div>
                {store.description && (
                    <p className="text-app-text mt-1 text-sm">
                        {store.description}
                    </p>
                )}
                <div className="text-app-text-light mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    {store.address && (
                        <span className="flex items-center gap-1">
                            <MapPinIcon className="size-3.5" />
                            {store.address.address}, {store.address.city}/
                            {store.address.state}
                        </span>
                    )}
                    {store.phone && (
                        <span className="flex items-center gap-1">
                            <PhoneIcon className="size-3.5" />
                            {store.phone}
                        </span>
                    )}
                </div>
                <ShareStore store={store} />
            </div>
            <div className="bg-app-cream/60 rounded-xl p-3 text-xs sm:text-right">
                <p className="text-app-text font-medium">
                    {deliveryText(store)}
                </p>
                {minOrder && <p className="text-app-text-light">{minOrder}</p>}
            </div>
        </header>
    )
}

// O link da loja para divulgar: o menu de compartilhar do celular (ou copiar o
// link, no computador) e o WhatsApp direto.
function ShareStore({ store }: { store: ShowcaseStore }) {
    const url = `${window.location.origin}/lojas/${store.slug}`
    const text = `Cardápio de ${store.name}`

    const share = async () => {
        if (navigator.share) {
            // cancelar o menu do celular também cai no catch: nada a avisar
            await navigator
                .share({ title: store.name, text, url })
                .catch(() => undefined)
            return
        }
        try {
            await navigator.clipboard.writeText(url)
            toast.success('Link da loja copiado.')
        } catch {
            toast.error(`Não deu para copiar. O link é ${url}`)
        }
    }

    const buttonClass =
        'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors'
    return (
        <div className="mt-3 flex flex-wrap gap-2">
            <button
                type="button"
                onClick={share}
                className={`${buttonClass} bg-app-cream text-app-green hover:bg-app-cream-dark`}
            >
                <Share2Icon className="size-3.5" />
                Compartilhar loja
            </button>
            <a
                href={`https://wa.me/?text=${encodeURIComponent(`${text}: ${url}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={`${buttonClass} bg-green-50 text-green-800 hover:bg-green-100`}
            >
                <MessageCircleIcon className="size-3.5" />
                Enviar no WhatsApp
            </a>
        </div>
    )
}

function StoreMenu({ store }: { store: ShowcaseStore }) {
    const [search, setSearch] = useState('')
    const menu = useRemoteData(`store-menu|${store.id}`, (signal) =>
        loadMenu(store.id, signal)
    )

    const words = normalizeText(search).split(' ').filter(Boolean)
    const visible = (menu.data ?? []).filter((product) => {
        if (words.length === 0) return true
        const text = normalizeText(
            `${product.name} ${product.description} ${getCategoryName(product.category)}`
        )
        return words.every((word) => text.includes(word))
    })
    const groups = groupByCategory(visible)

    return (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <nav className="text-app-text-light mb-6 flex items-center gap-2 text-sm">
                <Link
                    to="/"
                    className="hover:text-app-green flex items-center gap-1"
                >
                    <HomeIcon className="size-3.5" /> Início
                </Link>
                <span>/</span>
                <Link
                    to="/lojas"
                    className="hover:text-app-green"
                >
                    Lojas
                </Link>
                <span>/</span>
                <span className="text-app-green truncate font-medium">
                    {store.name}
                </span>
            </nav>

            <StoreHeader store={store} />

            {!store.isOpen && (
                <p
                    role="status"
                    className="mt-4 rounded-xl bg-zinc-100 p-3 text-sm text-zinc-700"
                >
                    {store.name} está fechada agora. Dá para ver o cardápio, mas
                    os pedidos voltam quando a loja abrir.
                </p>
            )}

            {menu.error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar o cardápio"
                    message={errorMessage(menu.error)}
                    onRetry={menu.reload}
                />
            ) : !menu.data ? (
                <Loading />
            ) : menu.data.length === 0 ? (
                <p className="text-app-text-light py-16 text-center text-sm">
                    Esta loja ainda não tem produtos à venda.
                </p>
            ) : (
                <>
                    <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                        <label className="border-app-border flex flex-1 items-center gap-2 rounded-xl border bg-white px-3 py-2 sm:max-w-sm">
                            <SearchIcon className="text-app-text-light size-4" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={`Buscar em ${store.name}`}
                                aria-label={`Buscar em ${store.name}`}
                                className="w-full bg-transparent text-sm outline-none"
                            />
                        </label>
                        <div className="no-scrollbar flex gap-2 overflow-x-auto">
                            {groups.map(([category]) => (
                                <a
                                    key={category}
                                    href={`#${sectionId(category)}`}
                                    className="border-app-border hover:bg-app-cream shrink-0 rounded-full border bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors"
                                >
                                    {getCategoryName(category)}
                                </a>
                            ))}
                        </div>
                    </div>

                    {groups.length === 0 ? (
                        <p className="text-app-text-light py-16 text-center text-sm">
                            Nada encontrado para “{search.trim()}”.
                        </p>
                    ) : (
                        groups.map(([category, products]) => (
                            <section
                                key={category}
                                id={sectionId(category)}
                                className="mt-10 scroll-mt-24"
                            >
                                <h2 className="text-app-green mb-4 text-lg font-semibold">
                                    {getCategoryName(category)}
                                </h2>
                                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:gap-8">
                                    {products.map((product) => (
                                        <ProductCard
                                            key={product.id}
                                            product={product}
                                        />
                                    ))}
                                </div>
                            </section>
                        ))
                    )}
                </>
            )}
        </div>
    )
}

export default StorePage

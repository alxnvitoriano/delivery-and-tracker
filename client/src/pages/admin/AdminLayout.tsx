import { Fragment, Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
    BarChart3Icon,
    BuildingIcon,
    LogOutIcon,
    ListPlusIcon,
    PackageSearchIcon,
    PlusIcon,
    ReceiptTextIcon,
    ShieldIcon,
    ShoppingBagIcon,
    StarIcon,
    StoreIcon,
    TruckIcon,
    Volume2Icon,
    VolumeXIcon,
} from 'lucide-react'
import Navbar from '../../components/Navbar'
import CartSidebar from '../../components/CartSidebar'
import Loading from '../../components/Loading'
import PushToggle from '../../components/Admin/PushToggle'
import { PanelStoreProvider } from '../../context/PanelStoreContext'
import { usePanelStore } from '../../context/usePanelStore'
import { useNewOrderAlert } from '../../hooks/useNewOrderAlert'
import { STORE_STATUS_LABELS } from '../../utils/stores'

// Painel das lojas: o mesmo para o LOJISTA (/painel, só a loja dele) e para o
// ADMIN da plataforma (/admin, com a escolha da loja e a lista de lojas).
const PANEL_LINKS = [
    { to: '', label: 'Dashboard', icon: BarChart3Icon },
    { to: '/products/new', label: 'Novo produto', icon: PlusIcon },
    { to: '/products', label: 'Produtos', icon: PackageSearchIcon },
    { to: '/options', label: 'Adicionais', icon: ListPlusIcon },
    { to: '/orders', label: 'Pedidos', icon: ShoppingBagIcon },
    { to: '/reviews', label: 'Avaliações', icon: StarIcon },
    { to: '/delivery-partners', label: 'Entregadores', icon: TruckIcon },
    { to: '/store', label: 'Minha loja', icon: StoreIcon },
]

const linkClass = (isActive: boolean) =>
    `flex shrink-0 items-center gap-3 whitespace-nowrap rounded-md p-2.5 text-sm transition-colors ${
        isActive
            ? 'bg-app-green text-white'
            : 'text-app-text-light hover:bg-orange-50 hover:text-zinc-900'
    }`

export default function AdminLayout() {
    return (
        <PanelStoreProvider>
            <PanelShell />
        </PanelStoreProvider>
    )
}

function PanelShell() {
    const { pathname } = useLocation()
    const { base, isPlatformAdmin, storeId, stores } = usePanelStore()
    // inscrições esperando a decisão da plataforma
    const pendingStores = stores.filter(
        (store) => store.status === 'PENDING'
    ).length
    // pedidos esperando a confirmação da loja, com aviso quando chega um novo
    const {
        pending: pendingOrders,
        soundOn,
        toggleSound,
    } = useNewOrderAlert(storeId)
    // "Produtos" também fica ativo na edição de um produto, mas não em "Novo produto"
    const isProductsSection =
        pathname.startsWith(`${base}/products`) &&
        pathname !== `${base}/products/new`

    const links: {
        to: string
        label: string
        icon: typeof BuildingIcon
        badge?: number
        badgeLabel?: string
    }[] = [
        ...PANEL_LINKS.map((link) => ({
            ...link,
            to: `${base}${link.to}`,
            ...(link.to === '/orders' && pendingOrders
                ? {
                      badge: pendingOrders,
                      badgeLabel: `${pendingOrders} aguardando confirmação`,
                  }
                : {}),
        })),
        ...(isPlatformAdmin
            ? [
                  {
                      to: '/admin/stores',
                      label: 'Lojas',
                      icon: BuildingIcon,
                      badge: pendingStores,
                      badgeLabel: `${pendingStores} aguardando aprovação`,
                  },
                  {
                      to: '/admin/fees',
                      label: 'Taxas',
                      icon: ReceiptTextIcon,
                  },
              ]
            : []),
        { to: '/', label: 'Voltar à vitrine', icon: LogOutIcon },
    ]

    return (
        <div className="bg-app-cream min-h-screen">
            <div className="max-lg:hidden">
                <Navbar />
            </div>

            <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8 lg:px-8 lg:py-8">
                {/* SIDEBAR: abas roláveis no celular, menu fixo no desktop */}
                <aside className="shrink-0 lg:w-64">
                    <div className="border-app-border rounded-2xl border bg-white p-3 lg:sticky lg:top-24 lg:p-4">
                        <h2 className="text-app-green flex items-center gap-2 px-2 text-lg font-semibold">
                            <ShieldIcon className="size-5 text-green-900" />{' '}
                            {isPlatformAdmin
                                ? 'Painel Admin'
                                : 'Painel da loja'}
                        </h2>
                        <StoreHeader />
                        <nav
                            aria-label="Seções do painel"
                            className="no-scrollbar flex gap-1.5 overflow-x-auto lg:flex-col"
                        >
                            {links.map((link) => (
                                <NavLink
                                    key={link.to}
                                    to={link.to}
                                    end
                                    className={({ isActive }) =>
                                        linkClass(
                                            link.to === `${base}/products`
                                                ? isProductsSection
                                                : isActive
                                        )
                                    }
                                >
                                    <link.icon className="size-4" />{' '}
                                    {link.label}
                                    {link.badge ? (
                                        <span
                                            className="bg-app-orange ml-auto rounded-full px-2 py-0.5 text-xs font-semibold text-white"
                                            aria-label={link.badgeLabel}
                                        >
                                            {link.badge}
                                        </span>
                                    ) : null}
                                </NavLink>
                            ))}
                        </nav>
                        {/* som do pedido novo: o clique também libera o áudio no navegador */}
                        <button
                            type="button"
                            onClick={toggleSound}
                            aria-pressed={soundOn}
                            className="text-app-text-light mt-2 flex w-full items-center gap-2 rounded-md p-2.5 text-xs transition-colors hover:bg-orange-50 hover:text-zinc-900"
                        >
                            {soundOn ? (
                                <Volume2Icon className="size-4" />
                            ) : (
                                <VolumeXIcon className="size-4" />
                            )}
                            {soundOn
                                ? 'Som de pedido novo ligado'
                                : 'Som de pedido novo desligado'}
                        </button>
                        <PushToggle />
                    </div>
                </aside>

                <main className="animate-fade-in min-w-0 flex-1">
                    {/* trocar de loja recria a página: nada da loja anterior fica na tela */}
                    <Suspense fallback={<Loading />}>
                        <Fragment key={storeId}>
                            <Outlet />
                        </Fragment>
                    </Suspense>
                </main>
            </div>

            <CartSidebar />
        </div>
    )
}

// A loja aberta: o ADMIN escolhe; o lojista só vê o nome da dele.
function StoreHeader() {
    const { isPlatformAdmin, storeId, store, stores, selectStore } =
        usePanelStore()

    return (
        <div className="border-app-border mt-3 mb-3 border-b px-2 pb-3 lg:mb-4 lg:pb-4">
            {isPlatformAdmin ? (
                <label className="block">
                    <span className="text-app-text-light text-xs font-medium">
                        Loja
                    </span>
                    <select
                        value={storeId}
                        onChange={(event) => selectStore(event.target.value)}
                        className="border-app-border mt-1 w-full rounded-lg border bg-white px-2.5 py-2 text-sm text-zinc-900"
                    >
                        {stores.map((item) => (
                            <option
                                key={item.id}
                                value={item.id}
                            >
                                {item.name}
                                {item.status === 'ACTIVE'
                                    ? ''
                                    : ` (${STORE_STATUS_LABELS[item.status]})`}
                            </option>
                        ))}
                    </select>
                </label>
            ) : (
                <p className="truncate text-sm font-medium text-zinc-900">
                    {store?.name ?? '…'}
                </p>
            )}
            {store && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs">
                    <span
                        aria-hidden
                        className={`size-2 rounded-full ${store.isOpen ? 'bg-green-500' : 'bg-zinc-400'}`}
                    />
                    <span className="text-app-text-light">
                        {store.isOpen ? 'Aberta' : 'Fechada'}
                        {store.status !== 'ACTIVE' &&
                            ` · ${STORE_STATUS_LABELS[store.status]}`}
                    </span>
                </p>
            )}
        </div>
    )
}

import { Suspense } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
    BarChart3Icon,
    LogOutIcon,
    PackageSearchIcon,
    PlusIcon,
    ShieldIcon,
    ShoppingBagIcon,
    StoreIcon,
    TruckIcon,
} from 'lucide-react'
import Navbar from '../../components/Navbar'
import CartSidebar from '../../components/CartSidebar'
import Loading from '../../components/Loading'

const ADMIN_LINKS = [
    { to: '/admin', label: 'Dashboard', icon: BarChart3Icon },
    { to: '/admin/products/new', label: 'Novo produto', icon: PlusIcon },
    { to: '/admin/products', label: 'Produtos', icon: PackageSearchIcon },
    { to: '/admin/orders', label: 'Pedidos', icon: ShoppingBagIcon },
    { to: '/admin/delivery-partners', label: 'Entregadores', icon: TruckIcon },
    { to: '/admin/store', label: 'Endereço da loja', icon: StoreIcon },
    { to: '/', label: 'Voltar à loja', icon: LogOutIcon },
]

const linkClass = (isActive: boolean) =>
    `flex shrink-0 items-center gap-3 whitespace-nowrap rounded-md p-2.5 text-sm transition-colors ${
        isActive
            ? 'bg-app-green text-white'
            : 'text-app-text-light hover:bg-orange-50 hover:text-zinc-900'
    }`

export default function AdminLayout() {
    const { pathname } = useLocation()
    // "Produtos" também fica ativo na edição de um produto, mas não em "Novo produto"
    const isProductsSection =
        pathname.startsWith('/admin/products') &&
        pathname !== '/admin/products/new'

    return (
        <div className="bg-app-cream min-h-screen">
            <div className="max-lg:hidden">
                <Navbar />
            </div>

            <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8 lg:px-8 lg:py-8">
                {/* SIDEBAR: abas roláveis no celular, menu fixo no desktop */}
                <aside className="shrink-0 lg:w-64">
                    <div className="border-app-border rounded-2xl border bg-white p-3 lg:sticky lg:top-24 lg:p-4">
                        <h2 className="border-app-border text-app-green mb-3 flex items-center gap-2 border-b px-2 pb-3 text-lg font-semibold lg:mb-4 lg:pb-4">
                            <ShieldIcon className="size-5 text-green-900" />{' '}
                            Painel Admin
                        </h2>
                        <nav
                            aria-label="Seções do painel"
                            className="no-scrollbar flex gap-1.5 overflow-x-auto lg:flex-col"
                        >
                            {ADMIN_LINKS.map((link) => (
                                <NavLink
                                    key={link.to}
                                    to={link.to}
                                    end
                                    className={({ isActive }) =>
                                        linkClass(
                                            link.to === '/admin/products'
                                                ? isProductsSection
                                                : isActive
                                        )
                                    }
                                >
                                    <link.icon className="size-4" />{' '}
                                    {link.label}
                                </NavLink>
                            ))}
                        </nav>
                    </div>
                </aside>

                <main className="animate-fade-in min-w-0 flex-1">
                    <Suspense fallback={<Loading />}>
                        <Outlet />
                    </Suspense>
                </main>
            </div>

            <CartSidebar />
        </div>
    )
}

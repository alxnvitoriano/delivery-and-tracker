import { Link } from 'react-router-dom'
import { MapPinIcon, StoreIcon } from 'lucide-react'
import type { ShowcaseStore } from '../types'
import { deliveryText, minOrderText } from '../utils/stores'

// Logo da loja; sem logo, a inicial do nome
export const StoreLogo = ({
    store,
    className = 'size-14',
}: {
    store: Pick<ShowcaseStore, 'name' | 'logo'>
    className?: string
}) =>
    store.logo ? (
        <img
            src={store.logo}
            alt=""
            loading="lazy"
            className={`${className} border-app-border shrink-0 rounded-2xl border bg-white object-cover`}
        />
    ) : (
        <span
            aria-hidden="true"
            className={`${className} flex-center bg-app-cream text-app-green shrink-0 rounded-2xl text-xl font-semibold`}
        >
            {store.name.trim().charAt(0).toUpperCase() || (
                <StoreIcon className="size-5" />
            )}
        </span>
    )

export const OpenBadge = ({ isOpen }: { isOpen: boolean }) => (
    <span
        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            isOpen ? 'bg-green-100 text-green-800' : 'bg-zinc-100 text-zinc-600'
        }`}
    >
        {isOpen ? 'Aberta' : 'Fechada agora'}
    </span>
)

// Cartão de uma loja na vitrine: leva à página dela
const StoreCard = ({ store }: { store: ShowcaseStore }) => {
    const minOrder = minOrderText(store)
    return (
        <Link
            to={`/lojas/${store.slug}`}
            className={`group animate-fade-in flex gap-4 rounded-2xl bg-white p-4 shadow transition-all hover:shadow-md ${
                store.isOpen ? '' : 'opacity-75'
            }`}
        >
            <StoreLogo store={store} />
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-app-green group-hover:text-app-orange truncate text-base font-semibold transition-colors">
                        {store.name}
                    </h3>
                    <OpenBadge isOpen={store.isOpen} />
                </div>
                {store.address && (
                    <p className="text-app-text-light mt-0.5 flex items-center gap-1 truncate text-xs">
                        <MapPinIcon className="size-3 shrink-0" />
                        {store.address.city}/{store.address.state}
                    </p>
                )}
                <p className="text-app-text mt-1.5 text-xs">
                    {deliveryText(store)}
                </p>
                {minOrder && (
                    <p className="text-app-text-light text-xs">{minOrder}</p>
                )}
            </div>
        </Link>
    )
}

export default StoreCard

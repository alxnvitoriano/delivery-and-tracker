import { Link, useSearchParams } from 'react-router-dom'
import { CalendarIcon, ChevronRightIcon, PackageIcon } from 'lucide-react'
import LoadError from '../components/LoadError'
import Loading from '../components/Loading'
import OrderStatusBadge from '../components/OrderStatusBadge'
import Pagination from '../components/Pagination'
import { useRemoteData } from '../hooks/useRemoteData'
import { errorMessage } from '../services/api'
import { listMyOrders } from '../services/orders'
import {
    countUnits,
    formatDate,
    formatOrderId,
    getPaymentLabel,
} from '../utils/orders'
import { formatPrice } from '../utils/pricing'

const PAGE_SIZE = 10
// miniaturas por pedido; o resto vira "+N"
const THUMBNAILS = 4

const MyOrders = () => {
    const [searchParams, setSearchParams] = useSearchParams()
    const page = Math.max(1, Number(searchParams.get('page')) || 1)

    const { data, error, reload, lastData } = useRemoteData(
        `my-orders|${page}`,
        (signal) => listMyOrders({ page, limit: PAGE_SIZE }, signal)
    )
    // a página anterior continua na tela enquanto a próxima chega
    const shown = data ?? lastData

    const goToPage = (next: number) => {
        setSearchParams(next > 1 ? { page: String(next) } : {})
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    return (
        <div className="bg-app-cream mb-20 min-h-screen">
            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <h1 className="text-app-green mb-6 text-2xl font-semibold">
                    Meus pedidos
                </h1>

                {error ? (
                    <LoadError
                        title="Não foi possível carregar seus pedidos"
                        message={errorMessage(error)}
                        onRetry={reload}
                    />
                ) : !shown ? (
                    <Loading />
                ) : shown.total === 0 ? (
                    <div className="py-16 text-center">
                        <PackageIcon className="text-app-border mx-auto mb-4 size-16" />
                        <h2 className="text-app-green mb-2 text-lg font-medium">
                            Você ainda não fez pedidos
                        </h2>
                        <p className="text-app-text-light mb-4 text-sm">
                            Seus pedidos aparecem aqui, com o andamento da
                            entrega.
                        </p>
                        <Link
                            className="bg-app-green hover:bg-app-green-light inline-flex rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors"
                            to="/products"
                        >
                            Ver produtos
                        </Link>
                    </div>
                ) : (
                    <>
                        <ul
                            aria-busy={!data}
                            className={`max-w-4xl space-y-4 transition-opacity ${data ? '' : 'opacity-60'}`}
                        >
                            {shown.items.map((order) => {
                                const units = countUnits(order)
                                return (
                                    <li key={order.id}>
                                        <Link
                                            to={`/orders/${order.id}`}
                                            className="block rounded-2xl bg-white p-5 transition-all hover:shadow"
                                        >
                                            <div className="mb-3 flex items-start justify-between gap-3">
                                                <div>
                                                    <p className="text-app-green text-sm font-medium">
                                                        Pedido{' '}
                                                        {formatOrderId(
                                                            order.id
                                                        )}
                                                    </p>
                                                    <p className="text-app-green mt-0.5 text-xs">
                                                        em {order.store.name}
                                                    </p>
                                                    <p className="text-app-text-light mt-1 flex items-center gap-2 text-xs">
                                                        <CalendarIcon className="size-3" />
                                                        {formatDate(
                                                            order.createdAt
                                                        )}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <OrderStatusBadge
                                                        status={order.status}
                                                    />
                                                    <ChevronRightIcon className="text-app-text-light size-4" />
                                                </div>
                                            </div>

                                            <div className="mb-3 flex items-center gap-2">
                                                {order.items
                                                    .slice(0, THUMBNAILS)
                                                    .map((item, i) => (
                                                        <img
                                                            key={i}
                                                            src={item.image}
                                                            alt={item.name}
                                                            className="border-app-border size-12 rounded-lg border object-cover sm:size-16"
                                                        />
                                                    ))}
                                                {order.items.length >
                                                    THUMBNAILS && (
                                                    <div className="bg-app-cream flex-center text-app-text-light size-12 rounded-lg text-xs font-semibold sm:size-16">
                                                        +
                                                        {order.items.length -
                                                            THUMBNAILS}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-between pt-3 text-sm">
                                                <span className="text-app-text-light">
                                                    {units}{' '}
                                                    {units === 1
                                                        ? 'item'
                                                        : 'itens'}{' '}
                                                    ·{' '}
                                                    {getPaymentLabel(
                                                        order.paymentMethod
                                                    )}
                                                </span>
                                                <span className="text-app-green font-semibold">
                                                    {formatPrice(order.total)}
                                                </span>
                                            </div>
                                        </Link>
                                    </li>
                                )
                            })}
                        </ul>
                        <Pagination
                            page={page}
                            totalPages={Math.ceil(shown.total / PAGE_SIZE)}
                            onChange={goToPage}
                            className="mt-8 max-w-4xl"
                        />
                    </>
                )}
            </div>
        </div>
    )
}

export default MyOrders

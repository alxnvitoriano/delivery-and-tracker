import { useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2Icon, WalletIcon } from 'lucide-react'
import type { PaymentAccount } from '../../types'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import {
    disconnectPaymentAccount,
    getPaymentAccount,
    startPaymentAccount,
} from '../../services/stores'
import { formatDate } from '../../utils/orders'
import { PLATFORM_FEE, formatPrice } from '../../utils/pricing'

interface Props {
    storeId: string
    // vai para a página do Mercado Pago (trocado nos testes)
    goTo?: (url: string) => void
}

const openPage = (url: string) => window.location.assign(url)

// "Receber online": a loja conecta a conta dela do Mercado Pago. Cada pagamento
// online cai direto nela, e a taxa de serviço vai para a plataforma.
export default function PaymentAccountCard({
    storeId,
    goTo = openPage,
}: Props) {
    const { data, error, reload, mutate } = useRemoteData(
        `payment-account|${storeId}`,
        (signal) => getPaymentAccount(storeId, signal)
    )
    const [busy, setBusy] = useState(false)

    const connect = async () => {
        setBusy(true)
        try {
            // continua ocupado: a página do Mercado Pago está abrindo
            goTo(await startPaymentAccount(storeId))
        } catch (err) {
            toast.error(errorMessage(err))
            setBusy(false)
        }
    }

    const disconnect = async () => {
        if (
            !window.confirm(
                'Desconectar o Mercado Pago? A loja volta a receber só na entrega.'
            )
        )
            return
        setBusy(true)
        try {
            const account = await disconnectPaymentAccount(storeId)
            mutate(() => account)
            toast.success('Conta desconectada.')
        } catch (err) {
            toast.error(errorMessage(err))
        } finally {
            setBusy(false)
        }
    }

    // a plataforma ainda não ligou o pagamento online: não há o que conectar
    if (data && !data.available) return null

    return (
        <section
            aria-labelledby="payment-account-title"
            className="border-app-border max-w-2xl space-y-4 rounded-2xl border bg-white p-6"
        >
            <h2
                id="payment-account-title"
                className="flex items-center gap-2 font-semibold text-zinc-900"
            >
                <WalletIcon className="text-app-green size-4" />
                Receber online
            </h2>
            {error !== undefined ? (
                <div role="alert">
                    <p className="text-sm text-red-700">
                        {errorMessage(error)}
                    </p>
                    <button
                        type="button"
                        onClick={reload}
                        className="text-app-green mt-1 text-sm font-semibold underline"
                    >
                        Tentar de novo
                    </button>
                </div>
            ) : !data ? (
                <p className="text-app-text-light text-sm">Carregando...</p>
            ) : (
                <>
                    <Status account={data} />
                    <ul className="text-app-text-light list-disc space-y-1 pl-5 text-sm">
                        <li>
                            O valor de cada pedido cai direto na conta da loja.
                            Só a taxa de serviço de {formatPrice(PLATFORM_FEE)},
                            paga pelo cliente, vai para o MucuriFood.
                        </li>
                        <li>
                            A tarifa do Mercado Pago é descontada da parte da
                            loja.
                        </li>
                        <li>
                            Se um pedido pago for cancelado, o cliente recebe o
                            valor de volta, e a parte da loja sai do saldo desta
                            conta. Sem saldo, o estorno fica pendente.
                        </li>
                    </ul>
                    <div className="flex flex-wrap items-center gap-3">
                        {data.status !== 'CONNECTED' && (
                            <button
                                type="button"
                                onClick={connect}
                                disabled={busy}
                                className="bg-app-green hover:bg-app-green-light flex-center w-full gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-colors disabled:cursor-wait disabled:opacity-70 sm:w-auto sm:px-8"
                            >
                                {busy && (
                                    <Loader2Icon className="size-4 animate-spin" />
                                )}
                                {data.status === 'RECONNECT'
                                    ? 'Conectar de novo'
                                    : 'Conectar Mercado Pago'}
                            </button>
                        )}
                        {data.status !== null && (
                            <button
                                type="button"
                                onClick={disconnect}
                                disabled={busy}
                                className="rounded-xl bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-200 disabled:cursor-wait disabled:opacity-70"
                            >
                                Desconectar
                            </button>
                        )}
                    </div>
                </>
            )}
        </section>
    )
}

function Status({ account }: { account: PaymentAccount }) {
    const { status, accountNumber, connectedAt } = account
    if (status === 'CONNECTED')
        return (
            <p className="text-sm text-zinc-700">
                <span className="font-medium text-green-700">
                    Recebendo Pix e cartão
                </span>{' '}
                na conta do Mercado Pago nº {accountNumber}
                {connectedAt && `, conectada em ${formatDate(connectedAt)}`}.
                Confira se é a conta da loja.
            </p>
        )
    if (status === 'RECONNECT')
        return (
            <p
                role="alert"
                className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
            >
                O Mercado Pago pediu uma nova autorização da conta nº{' '}
                {accountNumber}. Até lá, a loja só recebe na entrega, e os
                estornos de pedidos pagos online não funcionam.
            </p>
        )
    return (
        <p className="text-sm text-zinc-700">
            Hoje a loja só recebe na entrega. Conecte a conta do Mercado Pago{' '}
            <strong>da loja</strong> para aceitar também Pix e cartão no app.
        </p>
    )
}

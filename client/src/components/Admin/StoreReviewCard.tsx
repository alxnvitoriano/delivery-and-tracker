import { useState } from 'react'
import toast from 'react-hot-toast'
import {
    CheckCircle2Icon,
    CircleAlertIcon,
    KeyRoundIcon,
    Loader2Icon,
} from 'lucide-react'
import type { AdminStore, PanelStore } from '../../types'
import ReasonModal from '../ReasonModal'
import { errorMessage } from '../../services/api'
import { changeStoreStatus } from '../../services/stores'
import { getCategoryName } from '../../utils/categories'
import { formatDateTime } from '../../utils/orders'
import { formatPrice } from '../../utils/pricing'
import { STORE_STATUS_LABELS } from '../../utils/stores'

const plural = (count: number, one: string, many: string) =>
    `${count} ${count === 1 ? one : many}`

// O que o ADMIN confere antes de aprovar. Só o endereço no mapa é obrigatório
// (sem ele não há rota de entrega); o resto ajuda a decidir.
function Checklist({ store }: { store: AdminStore }) {
    const items = [
        {
            ok: store.location !== null,
            label: store.location
                ? 'Endereço no mapa'
                : store.status === 'ACTIVE'
                  ? 'Sem endereço no mapa'
                  : 'Sem endereço no mapa (obrigatório para aprovar)',
        },
        {
            ok: store.phone.trim() !== '',
            label: store.phone.trim() || 'Sem telefone da loja',
        },
        {
            ok: store.checklist.activeProducts > 0,
            label: plural(
                store.checklist.activeProducts,
                'produto à venda',
                'produtos à venda'
            ),
        },
        {
            ok: store.checklist.deliveryPartners > 0,
            label: plural(
                store.checklist.deliveryPartners,
                'entregador ativo',
                'entregadores ativos'
            ),
        },
    ]
    return (
        <ul
            aria-label="Checklist da aprovação"
            className="grid gap-1.5 text-sm sm:grid-cols-2"
        >
            {items.map((item) => (
                <li
                    key={item.label}
                    className={`flex items-center gap-2 ${item.ok ? 'text-zinc-700' : 'text-amber-700'}`}
                >
                    {item.ok ? (
                        <CheckCircle2Icon
                            className="text-app-green size-4 shrink-0"
                            aria-label="ok"
                        />
                    ) : (
                        <CircleAlertIcon
                            className="size-4 shrink-0"
                            aria-label="falta"
                        />
                    )}
                    {item.label}
                </li>
            ))}
        </ul>
    )
}

type ReasonDialog = 'REJECTED' | 'SUSPENDED' | null

interface Props {
    store: AdminStore
    isCurrent: boolean
    onChanged: (store: PanelStore) => void
    onManagers: () => void
    onOpenPanel: () => void
}

// Uma loja na lista do ADMIN: situação, checklist e as decisões possíveis
export default function StoreReviewCard({
    store,
    isCurrent,
    onChanged,
    onManagers,
    onOpenPanel,
}: Props) {
    const [approving, setApproving] = useState(false)
    const [dialog, setDialog] = useState<ReasonDialog>(null)

    const canApprove = store.status !== 'ACTIVE'
    const approveLabel = store.status === 'SUSPENDED' ? 'Reativar' : 'Aprovar'

    const approve = async () => {
        setApproving(true)
        try {
            const updated = await changeStoreStatus(store.id, {
                status: 'ACTIVE',
            })
            toast.success(
                store.status === 'SUSPENDED'
                    ? `${store.name} voltou para a vitrine.`
                    : `${store.name} aprovada e na vitrine!`
            )
            onChanged(updated)
        } catch (error) {
            toast.error(errorMessage(error))
        } finally {
            setApproving(false)
        }
    }

    // um erro aqui aparece dentro do modal
    const decide = async (
        status: 'REJECTED' | 'SUSPENDED',
        reason: string
    ) => {
        const updated = await changeStoreStatus(store.id, { status, reason })
        toast.success(
            status === 'REJECTED'
                ? `Inscrição de ${store.name} recusada.`
                : `${store.name} saiu da vitrine.`
        )
        setDialog(null)
        onChanged(updated)
    }

    return (
        <li className="border-app-border space-y-4 rounded-2xl border bg-white p-5">
            <div className="min-w-0">
                <p className="truncate font-semibold text-zinc-900">
                    {store.name}
                    {isCurrent && (
                        <span className="text-app-green ml-2 text-xs font-medium">
                            aberta no painel
                        </span>
                    )}
                </p>
                <p className="text-app-text-light text-sm">
                    {getCategoryName(store.category)} ·{' '}
                    {STORE_STATUS_LABELS[store.status]} ·{' '}
                    {store.isOpen ? 'Aberta' : 'Fechada'} · taxa{' '}
                    {formatPrice(store.deliveryFee)}
                </p>
                <p className="text-xs text-zinc-400">
                    /{store.slug} · inscrita em{' '}
                    {formatDateTime(store.createdAt)}
                    {store.statusChangedAt &&
                        ` · última decisão em ${formatDateTime(store.statusChangedAt)}`}
                </p>
            </div>

            {store.statusReason && (
                <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                    <span className="font-medium">Motivo:</span>{' '}
                    {store.statusReason}
                </p>
            )}

            <Checklist store={store} />

            <div className="flex flex-wrap gap-2">
                {canApprove && (
                    <button
                        type="button"
                        onClick={approve}
                        disabled={approving || store.location === null}
                        title={
                            store.location === null
                                ? 'A loja precisa do endereço no mapa'
                                : undefined
                        }
                        className="bg-app-green flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-950 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {approving && (
                            <Loader2Icon className="size-4 animate-spin" />
                        )}
                        {approveLabel}
                    </button>
                )}
                {store.status === 'PENDING' && (
                    <button
                        type="button"
                        onClick={() => setDialog('REJECTED')}
                        className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100"
                    >
                        Recusar
                    </button>
                )}
                {store.status === 'ACTIVE' && (
                    <button
                        type="button"
                        onClick={() => setDialog('SUSPENDED')}
                        className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100"
                    >
                        Suspender
                    </button>
                )}
                <button
                    type="button"
                    onClick={onManagers}
                    className="flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-200"
                >
                    <KeyRoundIcon className="size-4" /> Logins
                </button>
                <button
                    type="button"
                    onClick={onOpenPanel}
                    className="rounded-xl bg-orange-50 px-3 py-2 text-sm font-medium text-orange-700 transition-colors hover:bg-orange-100"
                >
                    Abrir no painel
                </button>
            </div>

            {dialog === 'REJECTED' && (
                <ReasonModal
                    title={`Recusar ${store.name}`}
                    description="O lojista recebe o motivo por e-mail e vê no painel. Depois, a loja ainda pode ser aprovada."
                    confirmLabel="Recusar inscrição"
                    busyLabel="Recusando..."
                    onConfirm={(reason) => decide('REJECTED', reason)}
                    onClose={() => setDialog(null)}
                />
            )}
            {dialog === 'SUSPENDED' && (
                <ReasonModal
                    title={`Suspender ${store.name}`}
                    description="A loja sai da vitrine e não recebe pedidos novos; os pedidos em andamento continuam. O lojista recebe o motivo por e-mail e vê no painel."
                    confirmLabel="Suspender loja"
                    busyLabel="Suspendendo..."
                    onConfirm={(reason) => decide('SUSPENDED', reason)}
                    onClose={() => setDialog(null)}
                />
            )}
        </li>
    )
}

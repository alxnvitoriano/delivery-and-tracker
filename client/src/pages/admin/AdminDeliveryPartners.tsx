import { useState } from 'react'
import { SendIcon, TruckIcon } from 'lucide-react'
import type { PartnerStatus, User } from '../../types'
import InvitePartnerModal from '../../components/Admin/InvitePartnerModal'
import PartnerCard from '../../components/Admin/PartnerCard'
import LoadError from '../../components/LoadError'
import Loading from '../../components/Loading'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import { listDeliveryPartners } from '../../services/users'

// quem espera a decisão da loja vem primeiro
const GROUPS: { status: PartnerStatus; title: string; hint?: string }[] = [
    {
        status: 'PENDING',
        title: 'Para conferir',
        hint: 'Confira os documentos pessoalmente antes de aprovar. Até lá, o entregador não recebe pedidos.',
    },
    { status: 'APPROVED', title: 'Aprovados' },
    { status: 'REJECTED', title: 'Recusados' },
]

// Entregadores da loja. Eles se cadastram sozinhos, pelo link do convite; aqui a
// loja confere, aprova ou recusa, e desativa quem parou de entregar.
export default function AdminDeliveryPartners() {
    const { storeId, store } = usePanelStore()
    const [inviting, setInviting] = useState(false)
    const { data, error, reload, mutate } = useRemoteData(
        `partners:${storeId}`,
        (signal) => listDeliveryPartners(storeId, signal)
    )

    if (!data && !error) return <Loading />

    const partners = data?.items ?? []
    const inStatus = (status: PartnerStatus) =>
        partners.filter((p) => p.deliveryPartner?.status === status)
    const activeCount = inStatus('APPROVED').filter((p) => p.isActive).length
    const pendingCount = inStatus('PENDING').length
    // a API não aceita cadastro para loja recusada ou suspensa
    const canInvite = store?.status === 'ACTIVE' || store?.status === 'PENDING'

    const applyChange = (updated: User) =>
        mutate((page) => ({
            ...page,
            items: page.items.map((p) => (p.id === updated.id ? updated : p)),
        }))

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl font-semibold text-zinc-900">
                        Entregadores
                    </h1>
                    {data && (
                        <p className="text-app-text-light text-sm">
                            {activeCount}{' '}
                            {activeCount === 1 ? 'ativo' : 'ativos'} ·{' '}
                            {pendingCount} para conferir
                        </p>
                    )}
                </div>
                {canInvite && (
                    <button
                        type="button"
                        onClick={() => setInviting(true)}
                        className="bg-app-green hover:bg-app-green-light flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors"
                    >
                        <SendIcon className="size-4" /> Convidar entregador
                    </button>
                )}
            </div>

            {error ? (
                <LoadError
                    title="Não foi possível carregar os entregadores"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : partners.length === 0 ? (
                <div className="border-app-border rounded-2xl border bg-white px-4 py-16 text-center">
                    <TruckIcon className="text-app-border mx-auto mb-3 size-12" />
                    <p className="mb-1 text-lg font-semibold text-zinc-900">
                        Nenhum entregador cadastrado
                    </p>
                    <p className="text-sm text-zinc-500">
                        Mande o convite: o entregador se cadastra e você aprova
                        aqui.
                    </p>
                </div>
            ) : (
                GROUPS.map(({ status, title, hint }) => {
                    const items = inStatus(status)
                    if (items.length === 0) return null
                    return (
                        <section
                            key={status}
                            aria-label={title}
                            className="space-y-3"
                        >
                            <div>
                                <h2 className="text-app-green font-semibold">
                                    {title} ({items.length})
                                </h2>
                                {hint && (
                                    <p className="text-app-text-light text-sm">
                                        {hint}
                                    </p>
                                )}
                            </div>
                            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                                {items.map((partner) => (
                                    <PartnerCard
                                        key={partner.id}
                                        partner={partner}
                                        onChanged={applyChange}
                                    />
                                ))}
                            </ul>
                        </section>
                    )
                })
            )}

            {inviting && store && (
                <InvitePartnerModal
                    store={store}
                    onClose={() => setInviting(false)}
                />
            )}
        </div>
    )
}

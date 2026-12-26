import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { EditIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import type { Option, PanelOptionGroup } from '../../types'
import AvailabilitySwitch from '../../components/Admin/AvailabilitySwitch'
import Loading from '../../components/Loading'
import LoadError from '../../components/LoadError'
import { usePanelStore } from '../../context/usePanelStore'
import { useRemoteData } from '../../hooks/useRemoteData'
import { errorMessage } from '../../services/api'
import {
    deleteOptionGroup,
    listOptionGroups,
    setOptionAvailability,
} from '../../services/optionGroups'
import { formatPrice } from '../../utils/pricing'
import { choiceRule } from '../../utils/productOptions'

const productCount = (count: number) =>
    count === 0
        ? 'Em nenhum produto ainda'
        : `Em ${count} produto${count === 1 ? '' : 's'}`

// Grupos de adicionais da loja (tamanho, complementos...). Cada um vale para
// vários produtos: o que faltar é desligado aqui uma vez só.
export default function AdminOptions() {
    const { base, storeId } = usePanelStore()
    const { data, error, reload, mutate } = useRemoteData(
        `option-groups:${storeId}`,
        (signal) => listOptionGroups(storeId, signal)
    )
    // opção ou grupo com uma alteração em andamento na API
    const [busyId, setBusyId] = useState<string | null>(null)

    const run = async (id: string, action: () => Promise<void>) => {
        setBusyId(id)
        try {
            await action()
        } catch (err) {
            toast.error(errorMessage(err))
        } finally {
            setBusyId(null)
        }
    }

    // sem confirmação: dá para desfazer no mesmo botão
    const handleToggle = (group: PanelOptionGroup, option: Option) =>
        run(option.id, async () => {
            const available = !option.isAvailable
            const saved = await setOptionAvailability(
                group.id,
                option.id,
                available
            )
            mutate((groups) =>
                groups.map((other) => (other.id === saved.id ? saved : other))
            )
            toast.success(
                available
                    ? `"${option.name}" disponível para pedidos`
                    : `"${option.name}" indisponível: os clientes não podem escolher`
            )
        })

    const handleDelete = (group: PanelOptionGroup) => {
        if (
            !window.confirm(
                `Excluir "${group.name}"? Ele sai de todos os produtos e não dá para desfazer. Os pedidos já feitos não mudam.`
            )
        )
            return
        void run(group.id, async () => {
            await deleteOptionGroup(group.id)
            mutate((groups) => groups.filter((other) => other.id !== group.id))
            toast.success(`"${group.name}" excluído`)
        })
    }

    return (
        <div className="border-app-border overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="border-app-border flex flex-wrap items-center justify-between gap-4 border-b px-6 py-5">
                <div>
                    <h1 className="text-xl font-semibold text-zinc-900">
                        Adicionais
                    </h1>
                    <p className="text-app-text-light text-sm">
                        Tamanhos, complementos e extras que o cliente escolhe no
                        produto.
                    </p>
                </div>
                <Link
                    to={`${base}/options/new`}
                    className="bg-app-green flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-950"
                >
                    <PlusIcon className="size-4" /> Novo grupo
                </Link>
            </div>
            {error !== undefined ? (
                <LoadError
                    title="Não foi possível carregar os adicionais"
                    message={errorMessage(error)}
                    onRetry={reload}
                />
            ) : !data ? (
                <Loading />
            ) : data.length === 0 ? (
                <p className="px-6 py-8 text-center text-sm text-zinc-500">
                    Nenhum grupo ainda. Crie um, como “Tamanho” ou
                    “Complementos”, e marque em quais produtos ele aparece.
                </p>
            ) : (
                <ul className="divide-app-border divide-y">
                    {data.map((group) => (
                        <li
                            key={group.id}
                            className="px-4 py-5 sm:px-6"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h2 className="font-semibold break-words text-zinc-900">
                                        {group.name}
                                    </h2>
                                    <p className="text-xs text-zinc-500">
                                        {choiceRule(group)} ·{' '}
                                        {productCount(group.productIds.length)}
                                    </p>
                                </div>
                                <div className="flex shrink-0 gap-2">
                                    <Link
                                        to={`${base}/options/${group.id}/edit`}
                                        aria-label={`Editar ${group.name}`}
                                        title="Editar"
                                        className="hover:text-app-orange rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-orange-50"
                                    >
                                        <EditIcon className="size-4" />
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(group)}
                                        disabled={busyId !== null}
                                        aria-label={`Excluir ${group.name}`}
                                        title="Excluir"
                                        className="rounded-lg bg-zinc-100 p-2 text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                        <Trash2Icon className="size-4" />
                                    </button>
                                </div>
                            </div>
                            <ul className="mt-3 space-y-2">
                                {group.options.map((option) => (
                                    <li
                                        key={option.id}
                                        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm"
                                    >
                                        <span className="min-w-0 break-words text-zinc-700">
                                            {option.name}{' '}
                                            {option.price > 0 && (
                                                <span className="text-zinc-400">
                                                    +{' '}
                                                    {formatPrice(option.price)}
                                                </span>
                                            )}
                                        </span>
                                        <AvailabilitySwitch
                                            name={option.name}
                                            isAvailable={option.isAvailable}
                                            busy={busyId !== null}
                                            onToggle={() =>
                                                void handleToggle(group, option)
                                            }
                                        />
                                    </li>
                                ))}
                            </ul>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

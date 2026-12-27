import toast from 'react-hot-toast'
import { CopyIcon, MessageCircleIcon } from 'lucide-react'
import type { PanelStore } from '../../types'
import { partnerInviteUrl } from '../../utils/partner'
import Modal from '../Modal'

interface Props {
    store: PanelStore
    onClose: () => void
}

// O entregador se cadastra sozinho: a loja manda o link e depois confere os dados
export default function InvitePartnerModal({ store, onClose }: Props) {
    const url = partnerInviteUrl(window.location.origin, store.slug)
    const text = `Cadastre-se para fazer as entregas de ${store.name} pelo MucuriFood: ${url}`

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url)
            toast.success('Link do convite copiado.')
        } catch {
            toast.error('Não deu para copiar. Selecione o link e copie.')
        }
    }

    const buttonClass =
        'flex-center flex-1 gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors'
    return (
        <Modal
            title="Convidar entregador"
            onClose={onClose}
            size="lg"
        >
            <div className="space-y-4 text-sm text-zinc-600">
                <p>
                    Mande este link para quem vai entregar por {store.name}. A
                    pessoa cria a própria senha e informa CPF, veículo, CNH e
                    placa. O cadastro aparece aqui para você conferir e aprovar.
                </p>
                <input
                    type="text"
                    readOnly
                    value={url}
                    aria-label="Link do convite"
                    onFocus={(e) => e.target.select()}
                    className="border-app-border bg-app-cream w-full rounded-xl border px-4 py-2.5 text-sm text-zinc-700 outline-none"
                />
                <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                        type="button"
                        onClick={copy}
                        className={`${buttonClass} bg-zinc-100 text-zinc-700 hover:bg-zinc-200`}
                    >
                        <CopyIcon className="size-4" /> Copiar link
                    </button>
                    <a
                        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${buttonClass} bg-app-green hover:bg-app-green-light text-white`}
                    >
                        <MessageCircleIcon className="size-4" /> Enviar no
                        WhatsApp
                    </a>
                </div>
            </div>
        </Modal>
    )
}

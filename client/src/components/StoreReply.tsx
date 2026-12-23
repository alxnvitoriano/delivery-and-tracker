import type { ReviewReply } from '../types'
import { formatDate } from '../utils/orders'

interface Props {
    storeName: string
    reply: ReviewReply
}

// A resposta da loja, logo abaixo do comentário do cliente
const StoreReply = ({ storeName, reply }: Props) => (
    <div className="bg-app-cream border-app-green mt-3 rounded-r-xl border-l-2 px-4 py-3">
        <p className="text-app-green text-xs font-semibold">
            Resposta de {storeName}
            <span className="text-app-text-light ml-2 font-normal">
                {formatDate(reply.at)}
            </span>
        </p>
        <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-line text-zinc-600">
            {reply.text}
        </p>
    </div>
)

export default StoreReply

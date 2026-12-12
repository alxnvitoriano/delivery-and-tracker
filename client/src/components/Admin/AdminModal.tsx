import { useEffect, useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from 'lucide-react'

interface Props {
    title: string
    onClose: () => void
    children: ReactNode
    size?: 'sm' | 'lg'
}

const AdminModal = ({ title, onClose, children, size = 'sm' }: Props) => {
    const titleId = useId()

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [onClose])

    // portal no <body>: um ancestral com transform (ex.: animate-fade-in) prenderia o
    // "fixed" dentro dele em vez de cobrir a tela
    return createPortal(
        <>
            <div
                className="bg-app-cream/80 fixed inset-0 z-50 backdrop-blur"
                onClick={onClose}
            />
            {/* pointer-events-none: o clique fora do painel chega ao fundo e fecha o modal */}
            <div className="flex-center pointer-events-none fixed inset-0 z-50 p-4">
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    className={`animate-fade-in pointer-events-auto max-h-full w-full overflow-y-auto rounded-2xl bg-white p-6 ${size === 'lg' ? 'max-w-lg' : 'max-w-sm'}`}
                >
                    <div className="mb-5 flex items-center justify-between gap-4">
                        <h2
                            id={titleId}
                            className="text-app-green text-lg font-semibold"
                        >
                            {title}
                        </h2>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Fechar"
                            className="hover:bg-app-cream rounded-lg p-2"
                        >
                            <XIcon className="size-5" />
                        </button>
                    </div>
                    {children}
                </div>
            </div>
        </>,
        document.body
    )
}

export default AdminModal

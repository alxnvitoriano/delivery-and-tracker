interface CancelModalProps {
    setCancelModal: (cancelModal: string | null) => void
    cancelReason: string
    setCancelReason: (cancelReason: string) => void
    handleCancel: () => void
    submitting: boolean
}

export default function CancelModal({
    setCancelModal,
    cancelReason,
    setCancelReason,
    handleCancel,
    submitting,
}: CancelModalProps) {
    const close = () => {
        setCancelModal(null)
        setCancelReason('')
    }

    return (
        <>
            <div
                className="fixed inset-0 z-50 bg-black/40"
                onClick={close}
            />
            <div className="flex-center pointer-events-none fixed inset-0 z-50 p-4">
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="cancel-modal-title"
                    className="animate-fade-in pointer-events-auto w-full max-w-sm rounded-2xl bg-white p-6"
                >
                    <h3
                        id="cancel-modal-title"
                        className="mb-2 text-lg font-semibold text-red-600"
                    >
                        Cancelar entrega
                    </h3>
                    <p className="mb-4 text-sm text-zinc-500">
                        Conte o motivo do cancelamento.
                    </p>
                    <textarea
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        rows={3}
                        aria-label="Motivo do cancelamento"
                        placeholder="Motivo..."
                        className="border-app-border mb-4 w-full resize-none rounded-xl border px-4 py-3 text-sm outline-none focus:border-red-400"
                    />
                    <div className="flex gap-2">
                        <button
                            onClick={close}
                            className="flex-1 rounded-xl bg-zinc-100 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-200"
                        >
                            Voltar
                        </button>
                        <button
                            onClick={handleCancel}
                            disabled={submitting}
                            className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                        >
                            {submitting
                                ? 'Cancelando...'
                                : 'Confirmar cancelamento'}
                        </button>
                    </div>
                </div>
            </div>
        </>
    )
}

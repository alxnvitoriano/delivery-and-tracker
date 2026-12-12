interface OtpModalProps {
    setOtpModal: (otpModal: string | null) => void
    otp: string
    setOtp: (otp: string) => void
    handleComplete: () => void
    submitting: boolean
}

export default function OtpModal({
    setOtpModal,
    otp,
    setOtp,
    handleComplete,
    submitting,
}: OtpModalProps) {
    const close = () => {
        setOtpModal(null)
        setOtp('')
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
                    aria-labelledby="otp-modal-title"
                    className="animate-fade-in pointer-events-auto w-full max-w-sm rounded-2xl bg-white p-6"
                >
                    <h3
                        id="otp-modal-title"
                        className="text-app-green mb-2 text-lg font-semibold"
                    >
                        Código de entrega
                    </h3>
                    <p className="mb-5 text-sm text-zinc-500">
                        Peça ao cliente o código de 6 dígitos que aparece na
                        página de acompanhamento do pedido.
                    </p>
                    <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        aria-label="Código de 6 dígitos"
                        maxLength={6}
                        value={otp}
                        onChange={(e) =>
                            setOtp(e.target.value.replace(/\D/g, ''))
                        }
                        placeholder="000000"
                        className="border-app-border focus:border-app-green mb-4 w-full rounded-xl border px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] outline-none"
                    />
                    <div className="flex gap-2">
                        <button
                            onClick={close}
                            className="flex-1 rounded-xl bg-zinc-100 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-200"
                        >
                            Voltar
                        </button>
                        <button
                            onClick={handleComplete}
                            disabled={otp.length !== 6 || submitting}
                            className="flex-1 rounded-xl bg-green-600 py-2.5 text-sm font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-50"
                        >
                            {submitting
                                ? 'Confirmando...'
                                : 'Confirmar entrega'}
                        </button>
                    </div>
                </div>
            </div>
        </>
    )
}

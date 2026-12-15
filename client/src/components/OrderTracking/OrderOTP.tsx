import { KeyRoundIcon } from 'lucide-react'

// Código de entrega: só o cliente vê, e o entregador pede na hora da entrega
export default function OrderOTP({ code }: { code: string }) {
    return (
        <div className="from-app-green to-app-green-light rounded-2xl bg-linear-to-r p-6 text-white">
            <div className="mb-3 flex items-center gap-3">
                <div className="flex-center size-10 rounded-full bg-white/15">
                    <KeyRoundIcon className="size-5" />
                </div>
                <div>
                    <h2 className="font-semibold">Código de entrega</h2>
                    <p className="text-xs text-white/70">
                        Informe ao entregador só quando receber o pedido.
                    </p>
                </div>
            </div>
            <p
                aria-label={`Código ${code.split('').join(' ')}`}
                className="mt-2 flex gap-2"
            >
                {code.split('').map((digit, i) => (
                    <span
                        key={i}
                        aria-hidden="true"
                        className="flex-center h-13 w-11 rounded-xl bg-white/15 font-mono text-2xl font-bold tracking-wider"
                    >
                        {digit}
                    </span>
                ))}
            </p>
        </div>
    )
}

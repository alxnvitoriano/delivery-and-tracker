import type { DeliveryProfile } from '../../types'
import { formatCpf, needsLicense } from '../../utils/partner'
import { getVehicleLabel } from '../Admin/vehicleOptions'

// Veículo e documentos do entregador. Só ele, a loja dele e a plataforma veem.
export default function PartnerDocuments({
    profile,
}: {
    profile: DeliveryProfile
}) {
    const rows = [
        ['Veículo', getVehicleLabel(profile.vehicleType)],
        ['CPF', profile.cpf && formatCpf(profile.cpf)],
        ...(needsLicense(profile.vehicleType)
            ? [
                  ['CNH', profile.cnh],
                  ['Placa', profile.plate],
              ]
            : []),
    ]
    return (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {rows.map(([label, value]) => (
                <div
                    key={label}
                    className="contents"
                >
                    <dt className="text-zinc-500">{label}</dt>
                    <dd
                        className={
                            value
                                ? 'font-medium text-zinc-800'
                                : 'text-amber-700'
                        }
                    >
                        {value || 'não informado'}
                    </dd>
                </div>
            ))}
        </dl>
    )
}

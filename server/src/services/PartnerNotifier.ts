import { UserRole } from '../enums/UserRole.js'
import { vehicleLabel } from '../enums/VehicleType.js'
import type { Store } from '../generated/prisma/client.js'
import type { UserRepository } from '../repositories/UserRepository.js'
import type { UserWithProfile } from '../types/auth.js'
import type { MailService, PartnerMailKind, PartnerUpdateMail } from './MailService.js'

// quantas contas da loja recebem o aviso de cadastro, no máximo
const MAX_RECIPIENTS = 50

export interface PartnerNotifierDeps {
    mail: MailService
    users: UserRepository
    // endereço do site, para os links do painel e do app do entregador
    appUrl: string
    // true: só devolve depois do envio (serverless, onde a função congela após a resposta)
    waitForDelivery?: boolean
    log?: (message: string, error?: unknown) => void
}

// Avisa por e-mail: a loja, quando um entregador envia (ou corrige) o cadastro; o
// entregador, quando a loja decide. Os documentos nunca vão no e-mail: a loja os vê
// no painel. Como no StoreNotifier, uma falha só vai para o log (o cadastro já
// mudou e continua valendo): a Promise devolvida nunca falha.
export class PartnerNotifier {
    private readonly log: (message: string, error?: unknown) => void

    constructor(private readonly deps: PartnerNotifierDeps) {
        this.log = deps.log ?? ((message, error) => console.error(message, error))
    }

    // para os lojistas ativos da loja; loja sem lojista (a da plataforma), para os ADMINs
    submitted(kind: 'signup' | 'resubmitted', store: Store, partner: UserWithProfile): Promise<void> {
        return this.notify(kind, partner, async () => {
            const { users, panel } = await this.storeStaff(store.id)
            return users.map((user) => ({
                kind,
                to: { name: user.name, email: user.email },
                store: { name: store.name },
                partner: {
                    name: partner.name,
                    phone: partner.phone ?? '',
                    vehicle: vehicleLabel(partner.deliveryPartner?.vehicleType ?? ''),
                },
                reason: null,
                url: this.link(panel),
            }))
        })
    }

    // para o entregador; reason só na recusa
    decision(kind: 'approved' | 'rejected', store: Store, partner: UserWithProfile, reason: string | null): Promise<void> {
        return this.notify(kind, partner, async () => [
            {
                kind,
                to: { name: partner.name, email: partner.email },
                store: { name: store.name },
                partner: null,
                reason,
                url: this.link('/delivery'),
            },
        ])
    }

    private async storeStaff(storeId: string): Promise<{ users: UserWithProfile[]; panel: string }> {
        const page = { isActive: true, skip: 0, take: MAX_RECIPIENTS }
        const managers = await this.deps.users.list({ ...page, role: UserRole.LOJISTA, storeId })
        if (managers.items.length > 0) return { users: managers.items, panel: '/painel/delivery-partners' }
        const admins = await this.deps.users.list({ ...page, role: UserRole.ADMIN })
        return { users: admins.items, panel: '/admin/delivery-partners' }
    }

    private link(path: string): string {
        return new URL(path, this.deps.appUrl).toString()
    }

    private async notify(
        kind: PartnerMailKind,
        partner: UserWithProfile,
        mails: () => Promise<PartnerUpdateMail[]>
    ): Promise<void> {
        const failed = (error: unknown): void =>
            this.log(`[mail] Falha ao enviar o aviso "${kind}" do entregador ${partner.id}`, error)
        const delivery = mails()
            .then((list) => Promise.all(list.map((mail) => this.deps.mail.sendPartnerUpdate(mail).catch(failed))))
            .then(() => undefined)
            .catch(failed)
        if (this.deps.waitForDelivery) await delivery
    }
}

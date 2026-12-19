import { UserRole } from '../enums/UserRole.js'
import type { Store, User } from '../generated/prisma/client.js'
import type { UserRepository } from '../repositories/UserRepository.js'
import type { MailService, StoreMailKind, StoreUpdateMail } from './MailService.js'

// quantas contas recebem o aviso, no máximo (ADMINs da plataforma ou logins da loja)
const MAX_RECIPIENTS = 50

export interface StoreNotifierDeps {
    mail: MailService
    users: UserRepository
    // endereço do site, para os links do painel
    appUrl: string
    // true: só devolve depois do envio (serverless, onde a função congela após a resposta)
    waitForDelivery?: boolean
    log?: (message: string, error?: unknown) => void
}

// decisão da plataforma que vira aviso aos lojistas
export type StoreDecision = Exclude<StoreMailKind, 'signup'>

// Avisa por e-mail: a plataforma, quando uma loja se inscreve; os lojistas, quando a
// plataforma decide sobre a loja. Como no OrderNotifier, uma falha só vai para o
// log (a loja já mudou e continua valendo): a Promise devolvida nunca falha.
export class StoreNotifier {
    private readonly log: (message: string, error?: unknown) => void

    constructor(private readonly deps: StoreNotifierDeps) {
        this.log = deps.log ?? ((message, error) => console.error(message, error))
    }

    // para cada ADMIN ativo
    signup(store: Store, owner: Pick<User, 'name' | 'phone'>): Promise<void> {
        return this.notify('signup', store, null, async () => {
            const admins = await this.deps.users.list({ role: UserRole.ADMIN, isActive: true, skip: 0, take: MAX_RECIPIENTS })
            return admins.items
        }, { name: owner.name, phone: owner.phone ?? '' })
    }

    // para cada lojista ativo da loja; reason só na recusa e na suspensão
    decision(kind: StoreDecision, store: Store, reason: string | null): Promise<void> {
        return this.notify(kind, store, reason, async () => {
            const managers = await this.deps.users.list({
                role: UserRole.LOJISTA,
                isActive: true,
                storeId: store.id,
                skip: 0,
                take: MAX_RECIPIENTS,
            })
            return managers.items
        })
    }

    private async notify(
        kind: StoreMailKind,
        store: Store,
        reason: string | null,
        recipients: () => Promise<User[]>,
        owner: StoreUpdateMail['owner'] = null
    ): Promise<void> {
        const url = new URL(kind === 'signup' ? '/admin/stores' : '/painel/store', this.deps.appUrl).toString()
        const delivery = recipients()
            .then((users) =>
                Promise.all(
                    users.map((user) =>
                        this.deps.mail
                            .sendStoreUpdate({
                                kind,
                                to: { name: user.name, email: user.email },
                                store: { name: store.name, phone: store.phone },
                                owner,
                                reason,
                                url,
                            })
                            .catch((error: unknown) =>
                                this.log(`[mail] Falha ao enviar o aviso "${kind}" da loja ${store.id}`, error)
                            )
                    )
                )
            )
            .then(() => undefined)
            .catch((error: unknown) => this.log(`[mail] Não foi possível avisar sobre a loja ${store.id} ("${kind}")`, error))
        if (this.deps.waitForDelivery) await delivery
    }
}

export interface PasswordResetMail {
    to: { name: string; email: string }
    resetUrl: string
    expiresInMinutes: number
}

// Para usar um provedor real (SMTP, Resend etc.), crie outra classe que
// implemente esta interface e passe-a para createApp em server.ts.
export interface MailService {
    sendPasswordReset(mail: PasswordResetMail): Promise<void>
}

// Desenvolvimento: escreve o link no terminal do servidor.
// Com revealLinks=false (produção) o link nunca vai para o log.
export class ConsoleMailService implements MailService {
    constructor(private readonly options: { revealLinks: boolean }) {}

    async sendPasswordReset(mail: PasswordResetMail): Promise<void> {
        if (!this.options.revealLinks) {
            console.warn('[mail] Provedor de e-mail não configurado: link de redefinição de senha não enviado.')
            return
        }
        console.info(
            `[mail] Redefinição de senha para ${mail.to.email} (válido por ${mail.expiresInMinutes} min):\n${mail.resetUrl}`
        )
    }
}

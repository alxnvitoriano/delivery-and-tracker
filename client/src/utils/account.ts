import type { User, UserRole } from '../types'
import type { ProfileChange } from '../services/users'

// Regras do formulário de Minha conta: as mesmas da API
// (server/src/validators/rules.ts e InputReader), para avisar antes de enviar.

export const ROLE_LABELS: Record<UserRole, string> = {
    CLIENTE: 'Cliente',
    ENTREGADOR: 'Entregador',
    ADMIN: 'Administrador',
    LOJISTA: 'Lojista',
}

const PHONE_PATTERN = /^\+?[\d\s().-]+$/
export const PASSWORD_MIN_LENGTH = 8

export type ProfileField = 'name' | 'phone'
export type PasswordField = 'currentPassword' | 'newPassword' | 'confirmation'

export type FieldErrors<K extends string> = Partial<Record<K, string>>

// O que mudou no formulário de dados, já limpo como a API guarda.
export const profileChange = (
    user: User,
    form: Record<ProfileField, string>
): { change: ProfileChange; errors: FieldErrors<ProfileField> } => {
    const errors: FieldErrors<ProfileField> = {}
    const change: ProfileChange = {}

    const name = form.name.trim().replace(/\s+/g, ' ')
    if (name.length < 2) errors.name = 'Informe o seu nome.'
    else if (name.length > 100) errors.name = 'Use no máximo 100 caracteres.'
    else if (name !== user.name) change.name = name

    const phone = form.phone.trim()
    if (!phone) {
        // a API ignora telefone vazio: quem já tem um (e todo entregador) troca, não apaga
        if (user.phone || user.role === 'ENTREGADOR')
            errors.phone = 'Informe um telefone para contato.'
    } else if (
        phone.length < 8 ||
        phone.length > 20 ||
        !PHONE_PATTERN.test(phone)
    ) {
        errors.phone = 'Telefone inválido.'
    } else if (phone !== user.phone) {
        change.phone = phone
    }

    return { change, errors }
}

export const passwordErrors = (
    form: Record<PasswordField, string>
): FieldErrors<PasswordField> => {
    const errors: FieldErrors<PasswordField> = {}
    const { currentPassword, newPassword, confirmation } = form
    if (!currentPassword) errors.currentPassword = 'Informe a senha atual.'

    if (newPassword.length < PASSWORD_MIN_LENGTH)
        errors.newPassword = `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`
    else if (!/\p{L}/u.test(newPassword) || !/\d/.test(newPassword))
        errors.newPassword = 'A senha deve conter letras e números.'
    else if (newPassword === currentPassword)
        errors.newPassword = 'A nova senha deve ser diferente da atual.'
    else if (confirmation !== newPassword)
        errors.confirmation = 'As senhas não conferem.'

    return errors
}

// "meus-dados-mucurifood-2026-12-19.json", com a data local de hoje
export const myDataFileName = (now = new Date()) => {
    const pad = (n: number) => String(n).padStart(2, '0')
    const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    return `meus-dados-mucurifood-${day}.json`
}

// salva um objeto como arquivo .json no aparelho
export const downloadJson = (fileName: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
}

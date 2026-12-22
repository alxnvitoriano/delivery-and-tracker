import { OPAQUE_TOKEN_PATTERN } from '../utils/token.js'
import { InputReader } from './InputReader.js'
import { NAME_RULE, PHONE_RULE } from './rules.js'

// Dados de uma conta nova. O papel nunca vem do cliente: quem cria decide.
export interface NewAccountInput {
    name: string
    email: string
    password: string
    phone?: string
}

export interface LoginInput {
    email: string
    password: string
}

export interface ResetPasswordInput {
    token: string
    password: string
}

// Cadastro público de clientes. Campos como "role" ou "isActive" são recusados com 400.
export const TERMS_REQUIRED_MESSAGE = 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.'

// a caixa "Li e aceito" do cadastro: só true serve
export const readTermsAcceptance = (reader: InputReader): void => {
    if (reader.requiredBoolean('acceptTerms') === false) reader.invalid('acceptTerms', TERMS_REQUIRED_MESSAGE)
}

// O aceite (acceptTerms: true) é obrigatório e não vai no resultado: toda conta
// criada por aqui aceitou a versão atual dos termos.
export const validateRegister = (body: unknown): NewAccountInput => {
    const reader = new InputReader(body, ['name', 'email', 'password', 'phone', 'acceptTerms'])
    const input: NewAccountInput = {
        name: reader.requiredString('name', NAME_RULE),
        email: reader.requiredEmail('email'),
        password: reader.requiredPassword('password', { enforcePolicy: true }),
        phone: reader.optionalString('phone', PHONE_RULE),
    }
    readTermsAcceptance(reader)
    reader.finish()
    return input
}

export const validateLogin = (body: unknown): LoginInput => {
    const reader = new InputReader(body, ['email', 'password'])
    const input: LoginInput = {
        email: reader.requiredEmail('email'),
        // no login não se aplica a política: senhas antigas continuam válidas
        password: reader.requiredPassword('password', { enforcePolicy: false }),
    }
    reader.finish()
    return input
}

export const validateForgotPassword = (body: unknown): { email: string } => {
    const reader = new InputReader(body, ['email'])
    const input = { email: reader.requiredEmail('email') }
    reader.finish()
    return input
}

export interface ChangePasswordInput {
    currentPassword: string
    newPassword: string
}

// Troca de senha com a sessão aberta. A atual não passa pela política
// (senhas antigas continuam válidas); a nova, sim, e precisa ser outra.
// DELETE da conta: a senha atual confirma que é o dono
export interface DeleteAccountInput {
    password: string
}

export const validateDeleteAccount = (body: unknown): DeleteAccountInput => {
    const reader = new InputReader(body, ['password'])
    const input: DeleteAccountInput = { password: reader.requiredPassword('password', { enforcePolicy: false }) }
    reader.finish()
    return input
}

export const validateChangePassword = (body: unknown): ChangePasswordInput => {
    const reader = new InputReader(body, ['currentPassword', 'newPassword'])
    const input: ChangePasswordInput = {
        currentPassword: reader.requiredPassword('currentPassword', { enforcePolicy: false }),
        newPassword: reader.requiredPassword('newPassword', { enforcePolicy: true }),
    }
    if (input.currentPassword && input.currentPassword === input.newPassword) {
        reader.invalid('newPassword', 'A nova senha deve ser diferente da atual.')
    }
    reader.finish()
    return input
}

export const validateResetPassword = (body: unknown): ResetPasswordInput => {
    const reader = new InputReader(body, ['token', 'password'])
    const input: ResetPasswordInput = {
        token: reader.requiredString('token', {
            max: 43,
            pattern: OPAQUE_TOKEN_PATTERN,
            patternMessage: 'Token inválido.',
        }),
        password: reader.requiredPassword('password', { enforcePolicy: true }),
    }
    reader.finish()
    return input
}

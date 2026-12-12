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
export const validateRegister = (body: unknown): NewAccountInput => {
    const reader = new InputReader(body, ['name', 'email', 'password', 'phone'])
    const input: NewAccountInput = {
        name: reader.requiredString('name', NAME_RULE),
        email: reader.requiredEmail('email'),
        password: reader.requiredPassword('password', { enforcePolicy: true }),
        phone: reader.optionalString('phone', PHONE_RULE),
    }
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

import { describe, expect, it } from 'vitest'
import type { User } from '../types'
import { passwordErrors, profileChange } from './account'

const user = (overrides: Partial<User> = {}): User => ({
    id: 'u1',
    name: 'Ana Souza',
    email: 'ana@teste.com',
    role: 'CLIENTE',
    isActive: true,
    phone: '(33) 99999-0000',
    avatar: '',
    lastLoginAt: null,
    createdAt: '',
    updatedAt: '',
    deliveryPartner: null,
    storeManager: null,
    ...overrides,
})

describe('profileChange', () => {
    it('envia só o que mudou, com o nome limpo como a API guarda', () => {
        const result = profileChange(user(), {
            name: '  Ana   Maria  Souza ',
            phone: '(33) 99999-0000',
        })
        expect(result).toEqual({
            change: { name: 'Ana Maria Souza' },
            errors: {},
        })
    })

    it('sem mudanças, não há o que enviar', () => {
        expect(
            profileChange(user(), {
                name: 'Ana Souza',
                phone: '(33) 99999-0000',
            })
        ).toEqual({ change: {}, errors: {} })
    })

    it('valida o nome e o formato do telefone', () => {
        expect(
            profileChange(user(), { name: 'A', phone: 'abc' }).errors
        ).toEqual({
            name: 'Informe o seu nome.',
            phone: 'Telefone inválido.',
        })
        expect(
            profileChange(user(), { name: 'Ana', phone: '1234' }).errors.phone
        ).toBe('Telefone inválido.')
    })

    it('telefone já cadastrado pode ser trocado, mas não apagado', () => {
        expect(
            profileChange(user(), { name: 'Ana Souza', phone: '  ' }).errors
                .phone
        ).toBe('Informe um telefone para contato.')
        expect(
            profileChange(user(), {
                name: 'Ana Souza',
                phone: '+55 33 98888-1111',
            }).change
        ).toEqual({ phone: '+55 33 98888-1111' })
    })

    it('cliente sem telefone pode deixar em branco; entregador não', () => {
        expect(
            profileChange(user({ phone: '' }), { name: 'Ana Souza', phone: '' })
        ).toEqual({ change: {}, errors: {} })
        expect(
            profileChange(user({ phone: '', role: 'ENTREGADOR' }), {
                name: 'Ana Souza',
                phone: '',
            }).errors.phone
        ).toBe('Informe um telefone para contato.')
    })
})

describe('passwordErrors', () => {
    const form = (overrides = {}) => ({
        currentPassword: 'Antiga123',
        newPassword: 'NovaSenha456',
        confirmation: 'NovaSenha456',
        ...overrides,
    })

    it('aceita uma troca válida', () => {
        expect(passwordErrors(form())).toEqual({})
    })

    it('aplica a política de senha da API', () => {
        expect(
            passwordErrors(form({ newPassword: 'Curta1' })).newPassword
        ).toBe('A senha deve ter pelo menos 8 caracteres.')
        expect(
            passwordErrors(form({ newPassword: 'semnumeros' })).newPassword
        ).toBe('A senha deve conter letras e números.')
        expect(
            passwordErrors(form({ newPassword: '12345678' })).newPassword
        ).toBe('A senha deve conter letras e números.')
    })

    it('exige a senha atual, uma senha nova diferente e a confirmação igual', () => {
        expect(passwordErrors(form({ currentPassword: '' }))).toEqual({
            currentPassword: 'Informe a senha atual.',
        })
        expect(
            passwordErrors(
                form({ newPassword: 'Antiga123', confirmation: 'Antiga123' })
            )
        ).toEqual({ newPassword: 'A nova senha deve ser diferente da atual.' })
        expect(passwordErrors(form({ confirmation: 'NovaSenha457' }))).toEqual({
            confirmation: 'As senhas não conferem.',
        })
    })
})

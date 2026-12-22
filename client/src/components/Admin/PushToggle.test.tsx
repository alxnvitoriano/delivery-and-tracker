import { act, fireEvent, render, screen } from '@testing-library/react'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    deletePushSubscription,
    getPushStatus,
    savePushSubscription,
} from '../../services/push'
import { base64UrlToBytes, forgetPushSubscription } from '../../utils/push'
import PushToggle from './PushToggle'

vi.mock('../../services/push', () => ({
    getPushStatus: vi.fn(),
    savePushSubscription: vi.fn(),
    deletePushSubscription: vi.fn(),
}))
vi.mock('react-hot-toast', () => ({
    default: { success: vi.fn(), error: vi.fn() },
}))

// chave pública VAPID de verdade tem 65 bytes, começando em 0x04
const KEY_TEXT = 'BA'.padEnd(87, 'Q')
const KEY = base64UrlToBytes(KEY_TEXT)
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/aparelho'

type FakeSubscription = {
    endpoint: string
    options: { applicationServerKey: ArrayBuffer | null }
    toJSON: () => PushSubscriptionJSON
    unsubscribe: ReturnType<typeof vi.fn>
}

const fakeSubscription = (key: Uint8Array = KEY): FakeSubscription => ({
    endpoint: ENDPOINT,
    options: { applicationServerKey: key.slice().buffer },
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
})

// o navegador: permissão, service worker e a inscrição atual
let permission: NotificationPermission
let current: FakeSubscription | null
const subscribe = vi.fn()
const requestPermission = vi.fn()
const register = vi.fn()

function installBrowser() {
    const pushManager = {
        getSubscription: vi.fn(async () => current),
        subscribe,
    }
    const registration = { pushManager }
    Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
            register,
            getRegistration: vi.fn(async () => registration),
            ready: Promise.resolve(registration),
        },
    })
    vi.stubGlobal('PushManager', function PushManager() {})
    // permission é lida na hora (getter), como no navegador
    const FakeNotification = Object.defineProperties(
        function Notification() {},
        {
            permission: { get: () => permission },
            requestPermission: { value: requestPermission },
        }
    )
    vi.stubGlobal('Notification', FakeNotification)
}

// deixa as promessas do navegador e da API terminarem
const settle = () =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
    })

beforeEach(() => {
    permission = 'default'
    current = null
    vi.mocked(getPushStatus).mockReset()
    vi.mocked(getPushStatus).mockResolvedValue({
        enabled: true,
        publicKey: KEY_TEXT,
    })
    vi.mocked(savePushSubscription).mockReset().mockResolvedValue(undefined)
    vi.mocked(deletePushSubscription).mockReset().mockResolvedValue(undefined)
    vi.mocked(toast.success).mockReset()
    vi.mocked(toast.error).mockReset()
    subscribe.mockReset()
    requestPermission.mockReset()
    register.mockReset().mockResolvedValue({})
    installBrowser()
})

afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'serviceWorker')
})

describe('base64UrlToBytes', () => {
    it('converte a chave em base64url (sem "=") nos bytes', () => {
        expect(Array.from(base64UrlToBytes('AQID_-8'))).toEqual([
            1, 2, 3, 255, 239,
        ])
        expect(KEY.length).toBe(65)
        expect(KEY[0]).toBe(4)
    })
})

describe('botão de notificações do painel', () => {
    it('ativa: pede permissão, inscreve com a chave do servidor e guarda no servidor', async () => {
        const created = fakeSubscription()
        requestPermission.mockImplementation(async () => {
            permission = 'granted'
            return 'granted'
        })
        subscribe.mockResolvedValue(created)

        render(<PushToggle />)
        await settle()
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Ativar notificações de pedido novo',
            })
        )
        await settle()

        expect(register).toHaveBeenCalledWith('/sw.js')
        const options = subscribe.mock.calls[0]?.[0]
        expect(options.userVisibleOnly).toBe(true)
        expect(Array.from(options.applicationServerKey)).toEqual(
            Array.from(KEY)
        )
        expect(savePushSubscription).toHaveBeenCalledWith(created.toJSON())
        expect(
            screen.getByRole('button', {
                name: 'Notificações ligadas neste aparelho',
            })
        ).toBeTruthy()
        expect(toast.success).toHaveBeenCalled()
    })

    it('se a pessoa bloquear, explica como liberar e não inscreve', async () => {
        requestPermission.mockImplementation(async () => {
            permission = 'denied'
            return 'denied'
        })
        render(<PushToggle />)
        await settle()
        fireEvent.click(screen.getByRole('button'))
        await settle()

        expect(subscribe).not.toHaveBeenCalled()
        expect(savePushSubscription).not.toHaveBeenCalled()
        expect(screen.getByText(/Notificações bloqueadas/)).toBeTruthy()
    })

    it('aparelho já ativado: mostra ligado, atualiza o servidor e desliga no clique', async () => {
        permission = 'granted'
        const device = fakeSubscription()
        current = device
        render(<PushToggle />)
        await settle()

        expect(savePushSubscription).toHaveBeenCalledTimes(1)
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Notificações ligadas neste aparelho',
            })
        )
        await settle()

        expect(deletePushSubscription).toHaveBeenCalledWith(ENDPOINT)
        expect(device.unsubscribe).toHaveBeenCalled()
        expect(
            screen.getByRole('button', {
                name: 'Ativar notificações de pedido novo',
            })
        ).toBeTruthy()
    })

    it('inscrição feita com outra chave (chaves trocadas no servidor) é descartada', async () => {
        permission = 'granted'
        const old = fakeSubscription(new Uint8Array(65).fill(7))
        current = old
        render(<PushToggle />)
        await settle()

        expect(old.unsubscribe).toHaveBeenCalled()
        expect(savePushSubscription).not.toHaveBeenCalled()
        expect(
            screen.getByRole('button', {
                name: 'Ativar notificações de pedido novo',
            })
        ).toBeTruthy()
    })

    it('servidor sem as chaves: o botão nem aparece', async () => {
        vi.mocked(getPushStatus).mockResolvedValue({
            enabled: false,
            publicKey: null,
        })
        const { container } = render(<PushToggle />)
        await settle()
        expect(container.innerHTML).toBe('')
    })

    it('navegador sem notificações: avisa', () => {
        vi.unstubAllGlobals()
        Reflect.deleteProperty(navigator, 'serviceWorker')
        render(<PushToggle />)
        expect(
            screen.getByText('Este navegador não recebe notificações.')
        ).toBeTruthy()
        expect(getPushStatus).not.toHaveBeenCalled()
    })
})

describe('forgetPushSubscription (ao sair da conta)', () => {
    it('apaga no servidor e cancela no navegador', async () => {
        const device = fakeSubscription()
        current = device
        await forgetPushSubscription()
        expect(deletePushSubscription).toHaveBeenCalledWith(ENDPOINT)
        expect(device.unsubscribe).toHaveBeenCalled()
    })

    it('nunca falha: sem inscrição, ou com o servidor fora do ar', async () => {
        await expect(forgetPushSubscription()).resolves.toBeUndefined()
        expect(deletePushSubscription).not.toHaveBeenCalled()

        const device = fakeSubscription()
        current = device
        vi.mocked(deletePushSubscription).mockRejectedValue(new Error('401'))
        await expect(forgetPushSubscription()).resolves.toBeUndefined()
        expect(device.unsubscribe).toHaveBeenCalled()
    })
})

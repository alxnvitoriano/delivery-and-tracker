import { act, renderHook } from '@testing-library/react'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, Paginated } from '../types'
import { listOrders } from '../services/orders'
import {
    NEW_ORDER_POLL_MS,
    notifyOrdersChanged,
    useNewOrderAlert,
} from './useNewOrderAlert'

vi.mock('../services/orders', () => ({ listOrders: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn() } }))

// só o id importa para a conferência
const page = (...ids: string[]): Paginated<Order> => ({
    items: ids.map((id) => ({ id }) as Order),
    total: ids.length,
    page: 1,
    limit: 5,
})

// deixa as promessas da API e os efeitos do React terminarem
const settle = () =>
    act(async () => {
        await Promise.resolve()
    })

beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    vi.mocked(listOrders).mockReset()
    vi.mocked(toast.success).mockReset()
    document.title = 'MucuriFood'
})

afterEach(() => {
    vi.useRealTimers()
})

describe('aviso de pedido novo no painel', () => {
    it('conta os pedidos aguardando, também no título da aba', async () => {
        vi.mocked(listOrders).mockResolvedValue(page('a', 'b'))
        const { result } = renderHook(() => useNewOrderAlert('loja-1'))
        await settle()

        expect(result.current.pending).toBe(2)
        expect(document.title).toBe('(2) MucuriFood')
        expect(vi.mocked(listOrders).mock.calls[0]?.[0]).toEqual({
            storeId: 'loja-1',
            status: 'PENDING',
            limit: 5,
        })
        // os pedidos que já estavam lá ao abrir não geram aviso
        expect(toast.success).not.toHaveBeenCalled()
    })

    it('avisa quando chega um pedido que não estava na conferência anterior', async () => {
        vi.mocked(listOrders).mockResolvedValue(page('a'))
        const { result } = renderHook(() => useNewOrderAlert('loja-1'))
        await settle()

        vi.mocked(listOrders).mockResolvedValue(page('b', 'a'))
        await act(async () => {
            vi.advanceTimersByTime(NEW_ORDER_POLL_MS)
        })
        await settle()

        expect(result.current.pending).toBe(2)
        expect(toast.success).toHaveBeenCalledTimes(1)
        expect(vi.mocked(toast.success).mock.calls[0]?.[0]).toBe(
            'Pedido novo! Confira em Pedidos.'
        )

        // a mesma lista de novo não repete o aviso
        await act(async () => {
            vi.advanceTimersByTime(NEW_ORDER_POLL_MS)
        })
        await settle()
        expect(toast.success).toHaveBeenCalledTimes(1)
    })

    it('pedido confirmado na tela de pedidos: o contador baixa na hora', async () => {
        vi.mocked(listOrders).mockResolvedValue(page('a'))
        const { result } = renderHook(() => useNewOrderAlert('loja-1'))
        await settle()
        expect(result.current.pending).toBe(1)

        vi.mocked(listOrders).mockResolvedValue(page())
        act(() => notifyOrdersChanged())
        await settle()
        expect(result.current.pending).toBe(0)
        expect(document.title).toBe('MucuriFood')
    })

    it('sem pedidos aguardando, o título fica como está', async () => {
        vi.mocked(listOrders).mockResolvedValue(page())
        const { result } = renderHook(() => useNewOrderAlert('loja-1'))
        await settle()

        expect(result.current.pending).toBe(0)
        expect(document.title).toBe('MucuriFood')
    })

    it('o som liga e desliga, e a escolha fica salva', async () => {
        vi.mocked(listOrders).mockResolvedValue(page())
        const { result } = renderHook(() => useNewOrderAlert('loja-1'))
        await settle()
        expect(result.current.soundOn).toBe(true)

        act(() => result.current.toggleSound())
        expect(result.current.soundOn).toBe(false)
        expect(localStorage.getItem('mucurifood:order-sound')).toBe('off')

        const again = renderHook(() => useNewOrderAlert('loja-1'))
        await settle()
        expect(again.result.current.soundOn).toBe(false)
    })

    it('sem loja, não consulta nada', async () => {
        const { result } = renderHook(() => useNewOrderAlert(undefined))
        await settle()
        expect(listOrders).not.toHaveBeenCalled()
        expect(result.current.pending).toBeNull()
    })
})

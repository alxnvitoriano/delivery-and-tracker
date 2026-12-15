import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shareMyLocation } from '../services/orders'
import { SHARE_EVERY_MS, useLocationSharing } from './useLocationSharing'

// GPS falso, instalado antes dos imports: o hook vê se o navegador tem GPS
// quando o módulo carrega
const gps = vi.hoisted(() => {
    type Watcher = { ok: PositionCallback; fail: PositionErrorCallback }
    const watchers = new Map<number, Watcher>()
    let nextId = 0
    const api = {
        watchPosition: vi.fn(
            (ok: PositionCallback, fail: PositionErrorCallback) => {
                nextId += 1
                watchers.set(nextId, { ok, fail })
                return nextId
            }
        ),
        clearWatch: vi.fn((id: number) => {
            watchers.delete(id)
        }),
        getCurrentPosition: vi.fn(),
    }
    Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: api,
    })
    return {
        api,
        watching: () => watchers.size,
        move: (latitude: number, longitude: number) => {
            const coords = {
                latitude,
                longitude,
                accuracy: 10,
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null,
            }
            for (const { ok } of [...watchers.values()])
                ok({ coords, timestamp: Date.now() } as GeolocationPosition)
        },
        fail: (code: 1 | 2 | 3) => {
            const error = {
                code,
                message: '',
                PERMISSION_DENIED: 1,
                POSITION_UNAVAILABLE: 2,
                TIMEOUT: 3,
            } as GeolocationPositionError
            for (const { fail } of [...watchers.values()]) fail(error)
        },
    }
})

vi.mock('../services/orders', () => ({ shareMyLocation: vi.fn() }))
const share = vi.mocked(shareMyLocation)

const PERMISSION_DENIED = 1
const POSITION_UNAVAILABLE = 2

// avança o relógio falso e deixa as promessas (o envio à API) terminarem
const wait = (ms: number) =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
    })
const move = (lat: number, lng: number) =>
    act(async () => {
        gps.move(lat, lng)
        await vi.advanceTimersByTimeAsync(0)
    })
const fail = (code: 1 | 2 | 3) =>
    act(async () => {
        gps.fail(code)
        await vi.advanceTimersByTimeAsync(0)
    })

const renderSharing = (onTheWay: boolean | undefined, onIdle = vi.fn()) =>
    renderHook(
        ({ onTheWay }: { onTheWay: boolean | undefined }) =>
            useLocationSharing(onTheWay, onIdle),
        { initialProps: { onTheWay } }
    )

beforeEach(() => {
    vi.useFakeTimers()
})
afterEach(() => {
    vi.useRealTimers()
})

describe('useLocationSharing', () => {
    it('fica desligado sem pedido em rota', () => {
        expect(renderSharing(false).result.current.status).toBe('off')
        expect(renderSharing(undefined).result.current.status).toBe('off')
        expect(gps.api.watchPosition).not.toHaveBeenCalled()
    })

    it('envia a primeira posição na hora e depois a cada 15 s', async () => {
        share.mockResolvedValue(1)
        const { result } = renderSharing(true)
        expect(result.current.status).toBe('locating')

        await move(-17.8540001234, -41.5040009876)
        // 6 casas decimais bastam (cerca de 10 cm)
        expect(share).toHaveBeenCalledExactlyOnceWith({
            lat: -17.854,
            lng: -41.504001,
        })
        expect(result.current.status).toBe('sharing')
        expect(result.current.sentAt).toBeInstanceOf(Date)

        // uma posição nova logo depois espera o ritmo
        await wait(4_000)
        await move(-17.855, -41.505)
        expect(share).toHaveBeenCalledTimes(1)

        await wait(SHARE_EVERY_MS - 4_000)
        expect(share).toHaveBeenCalledTimes(2)
        expect(share).toHaveBeenLastCalledWith({ lat: -17.855, lng: -41.505 })

        // parado no lugar, reenvia a última posição para ela continuar valendo
        await wait(SHARE_EVERY_MS)
        expect(share).toHaveBeenCalledTimes(3)
        expect(share).toHaveBeenLastCalledWith({ lat: -17.855, lng: -41.505 })
    })

    it('para e avisa a tela quando nenhum pedido recebe a posição', async () => {
        share.mockResolvedValue(0)
        const onIdle = vi.fn()
        const { result } = renderSharing(true, onIdle)

        await move(-17.854, -41.504)
        expect(onIdle).toHaveBeenCalledOnce()
        expect(result.current.status).toBe('off')
        expect(gps.watching()).toBe(0)

        await wait(SHARE_EVERY_MS * 2)
        expect(share).toHaveBeenCalledOnce()
    })

    it('volta a enviar quando outro pedido sai para entrega', async () => {
        share.mockResolvedValue(0)
        const { result, rerender } = renderSharing(true)
        await move(-17.854, -41.504)
        expect(result.current.status).toBe('off')

        rerender({ onTheWay: false })
        rerender({ onTheWay: true })
        expect(result.current.status).toBe('locating')
        expect(gps.api.watchPosition).toHaveBeenCalledTimes(2)
    })

    it('sem saber (undefined) mantém o envio; sem pedido em rota, desliga', () => {
        const { result, rerender } = renderSharing(true)
        expect(gps.watching()).toBe(1)

        rerender({ onTheWay: undefined })
        expect(result.current.status).toBe('locating')
        expect(gps.watching()).toBe(1)

        rerender({ onTheWay: false })
        expect(result.current.status).toBe('off')
        expect(gps.watching()).toBe(0)
    })

    it('com a localização bloqueada, avisa e para de pedir o GPS', async () => {
        const { result } = renderSharing(true)
        await fail(PERMISSION_DENIED)

        expect(result.current.status).toBe('denied')
        expect(gps.api.clearWatch).toHaveBeenCalled()
        await wait(SHARE_EVERY_MS)
        expect(share).not.toHaveBeenCalled()
    })

    it('sem sinal de GPS, avisa até a primeira posição chegar', async () => {
        share.mockResolvedValue(1)
        const { result } = renderSharing(true)

        await fail(POSITION_UNAVAILABLE)
        expect(result.current.status).toBe('unavailable')

        await move(-17.854, -41.504)
        expect(result.current.status).toBe('sharing')
    })

    it('quando o envio falha, avisa e tenta de novo no ciclo seguinte', async () => {
        share.mockRejectedValueOnce(new Error('sem internet'))
        share.mockResolvedValue(1)
        const { result } = renderSharing(true)

        await move(-17.854, -41.504)
        expect(result.current.status).toBe('failed')

        await wait(SHARE_EVERY_MS)
        expect(share).toHaveBeenCalledTimes(2)
        expect(result.current.status).toBe('sharing')
    })

    it('avisa quando o navegador não informa a localização', async () => {
        const original = Object.getOwnPropertyDescriptor(
            navigator,
            'geolocation'
        )
        Reflect.deleteProperty(navigator, 'geolocation')
        try {
            vi.resetModules()
            const { useLocationSharing: withoutGps } =
                await import('./useLocationSharing')
            const { result } = renderHook(() => withoutGps(true, vi.fn()))
            expect(result.current.status).toBe('unsupported')
        } finally {
            if (original)
                Object.defineProperty(navigator, 'geolocation', original)
        }
    })
})

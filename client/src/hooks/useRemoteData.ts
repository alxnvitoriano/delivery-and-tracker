import { useEffect, useEffectEvent, useState } from 'react'

interface Settled<T> {
    key: string
    data?: T
    error?: unknown
}

interface State<T> {
    settled: Settled<T> | null
    lastData?: T
}

/**
 * Carrega dados da API sempre que `key` muda; com `key` null não carrega nada.
 * A chamada anterior é cancelada, então uma resposta atrasada não sobrescreve
 * a de uma busca mais nova.
 *
 * - data/error: resultado da chave atual (undefined enquanto carrega)
 * - lastData: último resultado com sucesso, de qualquer chave; a tela pode
 *   mantê-lo visível enquanto a página seguinte chega
 * - mutate: altera o dado já carregado, depois de salvar algo na API (o
 *   lastData acompanha, para um reload não mostrar a versão antiga)
 */
export function useRemoteData<T>(
    key: string | null,
    load: (signal: AbortSignal) => Promise<T>
) {
    const [attempt, setAttempt] = useState(0)
    const requestKey = key === null ? null : `${attempt}|${key}`
    const [state, setState] = useState<State<T>>({ settled: null })
    const runLoad = useEffectEvent(load)

    useEffect(() => {
        if (requestKey === null) return
        const controller = new AbortController()
        runLoad(controller.signal).then(
            (data) => {
                if (!controller.signal.aborted)
                    setState({ settled: { key: requestKey, data }, lastData: data })
            },
            (error: unknown) => {
                if (!controller.signal.aborted)
                    setState((prev) => ({
                        ...prev,
                        settled: { key: requestKey, error },
                    }))
            }
        )
        return () => controller.abort()
    }, [requestKey])

    const { settled, lastData } = state
    const current = settled?.key === requestKey ? settled : null

    return {
        data: current?.data,
        error: current?.error,
        loading: requestKey !== null && current === null,
        lastData,
        reload: () => setAttempt((n) => n + 1),
        mutate: (update: (data: T) => T) =>
            setState((prev) => {
                const loaded = prev.settled
                if (loaded?.key !== requestKey || loaded.data === undefined)
                    return prev
                const data = update(loaded.data)
                return { settled: { ...loaded, data }, lastData: data }
            }),
    }
}

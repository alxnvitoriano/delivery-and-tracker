import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPage, reloadForNewVersion } from './lazyPage'

// Site aberto durante a publicação de uma versão nova: o arquivo da página some.

const NOW = 1_800_000_000_000

describe('reloadForNewVersion', () => {
    beforeEach(() => sessionStorage.clear())
    afterEach(() => vi.restoreAllMocks())

    it('recarrega uma vez e não entra em repetição', () => {
        const reload = vi.fn()
        expect(reloadForNewVersion(NOW, reload)).toBe(true)
        expect(reloadForNewVersion(NOW + 5_000, reload)).toBe(false)
        expect(reload).toHaveBeenCalledTimes(1)
    })

    it('recarrega de novo em outra versão, mais tarde', () => {
        const reload = vi.fn()
        reloadForNewVersion(NOW, reload)
        expect(reloadForNewVersion(NOW + 60_000, reload)).toBe(true)
        expect(reload).toHaveBeenCalledTimes(2)
    })

    it('sem internet, não recarrega', () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
        const reload = vi.fn()
        expect(reloadForNewVersion(NOW, reload)).toBe(false)
        expect(reload).not.toHaveBeenCalled()
    })
})

describe('loadPage', () => {
    const missing = () => Promise.reject(new TypeError('Failed to fetch'))

    it('devolve a página que baixou, sem recarregar', async () => {
        const reload = vi.fn(() => true)
        await expect(
            loadPage(() => Promise.resolve('página'), reload)
        ).resolves.toBe('página')
        expect(reload).not.toHaveBeenCalled()
    })

    it('se já recarregou e não adiantou, repassa o erro', async () => {
        await expect(loadPage(missing, () => false)).rejects.toThrow(
            'Failed to fetch'
        )
    })
})

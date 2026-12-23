import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fitWithin, preparePhoto } from './photo'

describe('fitWithin', () => {
    it('reduz pelo lado maior, sem distorcer', () => {
        expect(fitWithin(4032, 3024)).toEqual({ width: 1200, height: 900 })
        expect(fitWithin(3024, 4032)).toEqual({ width: 900, height: 1200 })
        expect(fitWithin(2400, 2400)).toEqual({ width: 1200, height: 1200 })
    })

    it('não aumenta foto pequena nem zera um lado muito fino', () => {
        expect(fitWithin(640, 480)).toEqual({ width: 640, height: 480 })
        expect(fitWithin(12000, 3)).toEqual({ width: 1200, height: 1 })
    })
})

describe('preparePhoto', () => {
    beforeEach(() => {
        URL.createObjectURL = vi.fn(() => 'blob:original')
        URL.revokeObjectURL = vi.fn()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('arquivo que não é imagem: falha e libera a memória', async () => {
        vi.stubGlobal(
            'Image',
            class {
                src = ''
                decode = () => Promise.reject(new Error('não é imagem'))
            }
        )
        await expect(preparePhoto(new Blob(['texto']))).rejects.toThrow()
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:original')
    })
})

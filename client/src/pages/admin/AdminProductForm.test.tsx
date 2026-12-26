import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PanelOptionGroup, Product } from '../../types'
import { PanelStoreContext } from '../../context/usePanelStore'
import { ApiError } from '../../services/api'
import { getImageStatus, uploadImage } from '../../services/images'
import { listOptionGroups } from '../../services/optionGroups'
import {
    createProduct,
    getProduct,
    updateProduct,
} from '../../services/products'
import { preparePhoto } from '../../utils/photo'
import AdminProductForm from './AdminProductForm'

vi.mock('../../services/products', () => ({
    createProduct: vi.fn(),
    getProduct: vi.fn(),
    updateProduct: vi.fn(),
}))
vi.mock('../../services/optionGroups', () => ({ listOptionGroups: vi.fn() }))
vi.mock('../../services/images', () => ({
    getImageStatus: vi.fn(),
    uploadImage: vi.fn(),
}))
// o jsdom não desenha imagens: a redução da foto é conferida no navegador
vi.mock('../../utils/photo', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../utils/photo')>()),
    preparePhoto: vi.fn(),
}))

const UPLOADED = 'https://loja.public.blob.vercel-storage.com/stores/s2/a.jpg'
const SAVED = 'https://cdn.exemplo.com/antiga.jpg'
const SMALL_PHOTO = new Blob(['menor'], { type: 'image/jpeg' })

const GROUP: PanelOptionGroup = {
    id: 'g1',
    storeId: 's9',
    name: 'Molhos',
    minChoices: 0,
    maxChoices: 2,
    options: [
        { id: 'o1', name: 'Barbecue', price: 0, isAvailable: true },
        { id: 'o2', name: 'Alho', price: 1, isAvailable: true },
    ],
    productIds: ['p1'],
}
const EXTRAS = { ...GROUP, id: 'g2', name: 'Extras', productIds: [] }

const PRODUCT = {
    id: 'p1',
    storeId: 's9',
    name: 'X-Tudo',
    description: '',
    price: 25,
    originalPrice: null,
    image: SAVED,
    category: 'lanchonetes',
    unit: 'un',
    isAvailable: true,
    isActive: true,
    optionGroups: [GROUP],
} as Partial<Product> as Product

const renderForm = (path = '/painel/products/new') =>
    render(
        <PanelStoreContext.Provider
            value={{
                base: '/painel',
                isPlatformAdmin: false,
                storeId: 's2',
                store: undefined,
                storeError: undefined,
                reloadStore: vi.fn(),
                stores: [],
                selectStore: vi.fn(),
                storeSaved: vi.fn(),
                reloadStores: vi.fn(),
            }}
        >
            <MemoryRouter initialEntries={[path]}>
                <Routes>
                    <Route
                        path="/painel/products"
                        element={<p>lista de produtos</p>}
                    />
                    <Route
                        path="/painel/products/new"
                        element={<AdminProductForm />}
                    />
                    <Route
                        path="/painel/products/:id/edit"
                        element={<AdminProductForm />}
                    />
                </Routes>
            </MemoryRouter>
        </PanelStoreContext.Provider>
    )

const type = (label: string | RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })

const fillText = () => {
    type('Nome', 'X-Tudo')
    type('Preço (R$)', '25')
    type('Unidade', 'un')
}

const pickPhoto = async () => {
    const button = await screen.findByRole('button', { name: /foto$/ })
    await waitFor(() =>
        expect((button as HTMLButtonElement).disabled).toBe(false)
    )
    const file = new File(['original'], 'IMG_1.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Arquivo da foto'), {
        target: { files: [file] },
    })
    return file
}

const save = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Salvar produto' }))

describe('foto do produto', () => {
    beforeEach(() => {
        vi.mocked(getImageStatus).mockResolvedValue({ enabled: true })
        vi.mocked(uploadImage).mockResolvedValue(UPLOADED)
        vi.mocked(preparePhoto).mockResolvedValue(SMALL_PHOTO)
        vi.mocked(createProduct).mockResolvedValue(PRODUCT)
        vi.mocked(updateProduct).mockResolvedValue(PRODUCT)
        vi.mocked(getProduct).mockResolvedValue(PRODUCT)
        vi.mocked(listOptionGroups).mockResolvedValue([])
        URL.createObjectURL = vi.fn(() => 'blob:previa')
        URL.revokeObjectURL = vi.fn()
    })

    it('mostra a prévia e só envia a foto reduzida ao salvar', async () => {
        renderForm()
        fillText()
        const file = await pickPhoto()

        const preview = await screen.findByAltText('Prévia: foto do produto')
        expect(preview.getAttribute('src')).toBe('blob:previa')
        expect(vi.mocked(preparePhoto).mock.calls[0][0]).toBe(file)
        expect(uploadImage).not.toHaveBeenCalled()

        save()
        expect(await screen.findByText('lista de produtos')).toBeTruthy()
        expect(uploadImage).toHaveBeenCalledWith(SMALL_PHOTO, 's2')
        expect(createProduct).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'X-Tudo', image: UPLOADED }),
            's2'
        )
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:previa')
    })

    it('sem foto nem link, pede a foto e não salva', async () => {
        renderForm()
        fillText()
        save()

        expect(
            await screen.findByText('Escolha a foto do produto.')
        ).toBeTruthy()
        expect(createProduct).not.toHaveBeenCalled()
    })

    it('se salvar falhar, a nova tentativa não envia a foto de novo', async () => {
        vi.mocked(createProduct).mockRejectedValueOnce(
            new ApiError(500, 'INTERNAL_ERROR', 'Erro interno do servidor.')
        )
        renderForm()
        fillText()
        await pickPhoto()
        await screen.findByAltText('Prévia: foto do produto')

        save()
        await waitFor(() => expect(createProduct).toHaveBeenCalledTimes(1))
        const button = await screen.findByRole('button', {
            name: 'Salvar produto',
        })
        expect(
            screen.getByAltText('Prévia: foto do produto').getAttribute('src')
        ).toBe(UPLOADED)

        fireEvent.click(button)
        expect(await screen.findByText('lista de produtos')).toBeTruthy()
        expect(uploadImage).toHaveBeenCalledTimes(1)
        expect(vi.mocked(createProduct).mock.calls[1][0].image).toBe(UPLOADED)
    })

    it('se o envio da foto falhar, o produto não é salvo e a foto continua lá', async () => {
        vi.mocked(uploadImage).mockRejectedValue(
            new ApiError(503, 'IMAGE_STORAGE_UNAVAILABLE', 'Tente de novo.')
        )
        renderForm()
        fillText()
        await pickPhoto()
        await screen.findByAltText('Prévia: foto do produto')

        save()
        await waitFor(() => expect(uploadImage).toHaveBeenCalled())
        await screen.findByRole('button', { name: 'Salvar produto' })
        expect(createProduct).not.toHaveBeenCalled()
        expect(
            screen.getByAltText('Prévia: foto do produto').getAttribute('src')
        ).toBe('blob:previa')
    })

    it('ao editar, envia para a loja do produto; desfazer volta à foto salva', async () => {
        renderForm('/painel/products/p1/edit')
        await screen.findByDisplayValue('X-Tudo')
        await pickPhoto()
        fireEvent.click(await screen.findByRole('button', { name: 'Desfazer' }))
        expect(
            screen.getByAltText('Prévia: foto do produto').getAttribute('src')
        ).toBe(SAVED)

        await pickPhoto()
        await screen.findByText(/será enviada quando você salvar/)
        save()
        expect(await screen.findByText('lista de produtos')).toBeTruthy()
        expect(uploadImage).toHaveBeenCalledWith(SMALL_PHOTO, 's9')
        const sent = vi.mocked(updateProduct).mock.calls[0][1]
        expect(sent.image).toBe(UPLOADED)
        // campo que saiu do painel: sem mandar, a API mantém o que está salvo
        expect(sent).not.toHaveProperty('isOrganic')
    })

    it('não deixa salvar enquanto a foto está sendo reduzida', async () => {
        let finish: (blob: Blob) => void = () => {}
        vi.mocked(preparePhoto).mockReturnValue(
            new Promise((resolve) => {
                finish = resolve
            })
        )
        renderForm()
        await pickPhoto()
        const button = screen.getByRole('button', {
            name: 'Salvar produto',
        }) as HTMLButtonElement
        expect(screen.getByText('Preparando...')).toBeTruthy()
        expect(button.disabled).toBe(true)

        finish(SMALL_PHOTO)
        await screen.findByAltText('Prévia: foto do produto')
        expect(button.disabled).toBe(false)
    })

    it('arquivo que não abre: avisa e não guarda nada', async () => {
        vi.mocked(preparePhoto).mockRejectedValue(new Error('decode'))
        renderForm()
        await pickPhoto()

        expect(
            await screen.findByText(/Não foi possível abrir esta foto/)
        ).toBeTruthy()
        expect(screen.queryByAltText('Prévia: foto do produto')).toBeNull()
    })

    it('o link continua valendo, sem envio de foto', async () => {
        renderForm()
        fillText()
        fireEvent.click(screen.getByRole('button', { name: 'Usar um link' }))
        type('URL da imagem', SAVED)
        save()

        expect(await screen.findByText('lista de produtos')).toBeTruthy()
        expect(uploadImage).not.toHaveBeenCalled()
        expect(vi.mocked(createProduct).mock.calls[0][0].image).toBe(SAVED)
    })

    it.each([
        ['desligado', () => Promise.resolve({ enabled: false })],
        ['sem resposta', () => Promise.reject(new Error('rede'))],
    ])('servidor de fotos %s: sobra só o campo de link', async (_, status) => {
        vi.mocked(getImageStatus).mockImplementation(status)
        renderForm()

        expect(await screen.findByLabelText('URL da imagem')).toBeTruthy()
        expect(screen.queryByRole('button', { name: /foto$/ })).toBeNull()
        expect(
            screen.queryByRole('button', { name: 'Usar um link' })
        ).toBeNull()
    })
})

describe('adicionais do produto', () => {
    const checkbox = (name: RegExp) =>
        screen.findByRole<HTMLInputElement>('checkbox', { name })

    beforeEach(() => {
        vi.mocked(getImageStatus).mockResolvedValue({ enabled: false })
        vi.mocked(updateProduct).mockResolvedValue(PRODUCT)
        vi.mocked(getProduct).mockResolvedValue(PRODUCT)
        vi.mocked(listOptionGroups).mockResolvedValue([GROUP, EXTRAS])
    })

    it('mostra os grupos da loja do produto e salva os marcados', async () => {
        renderForm('/painel/products/p1/edit')
        expect((await checkbox(/Molhos/)).checked).toBe(true)
        expect((await checkbox(/Extras/)).checked).toBe(false)
        expect(vi.mocked(listOptionGroups).mock.calls[0][0]).toBe('s9')

        fireEvent.click(await checkbox(/Extras/))
        fireEvent.click(await checkbox(/Molhos/))
        save()
        expect(await screen.findByText('lista de produtos')).toBeTruthy()
        expect(
            vi.mocked(updateProduct).mock.calls[0][1].optionGroupIds
        ).toEqual(['g2'])
    })

    it('sem mexer, ou se a lista falhar, o produto fica com os que tem', async () => {
        vi.mocked(listOptionGroups).mockRejectedValue(new Error('rede'))
        renderForm('/painel/products/p1/edit')
        expect(
            await screen.findByText(/Não foi possível carregar os adicionais/)
        ).toBeTruthy()
        save()
        expect(await screen.findByText('lista de produtos')).toBeTruthy()
        expect(vi.mocked(updateProduct).mock.calls[0][1]).not.toHaveProperty(
            'optionGroupIds'
        )
    })
})

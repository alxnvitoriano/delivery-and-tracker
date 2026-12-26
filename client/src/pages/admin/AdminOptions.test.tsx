import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import toast from 'react-hot-toast'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PanelOptionGroup, Product } from '../../types'
import {
    PanelStoreContext,
    type PanelStoreContextType,
} from '../../context/usePanelStore'
import { ApiError } from '../../services/api'
import {
    createOptionGroup,
    deleteOptionGroup,
    listOptionGroups,
    setOptionAvailability,
    updateOptionGroup,
} from '../../services/optionGroups'
import { listStoreProducts } from '../../services/products'
import AdminOptionForm from './AdminOptionForm'
import AdminOptions from './AdminOptions'

// Adicionais no painel: a lista, com a chave de cada opção, e o formulário.

vi.mock('../../services/optionGroups', () => ({
    createOptionGroup: vi.fn(),
    deleteOptionGroup: vi.fn(),
    listOptionGroups: vi.fn(),
    setOptionAvailability: vi.fn(),
    updateOptionGroup: vi.fn(),
}))
vi.mock('../../services/products', () => ({ listStoreProducts: vi.fn() }))

const GROUP: PanelOptionGroup = {
    id: 'g1',
    storeId: 's1',
    name: 'Complementos',
    minChoices: 0,
    maxChoices: 2,
    options: [
        { id: 'o1', name: 'Granola', price: 2.5, isAvailable: true },
        { id: 'o2', name: 'Banana', price: 0, isAvailable: true },
    ],
    productIds: ['p1'],
}

const PRODUCTS = [
    { id: 'p1', name: 'Açaí', isActive: true },
    { id: 'p2', name: 'Vitamina', isActive: false },
] as Product[]

const renderPanel = (path = '/painel/options') =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <PanelStoreContext.Provider
                value={
                    {
                        base: '/painel',
                        isPlatformAdmin: false,
                        storeId: 's1',
                    } as PanelStoreContextType
                }
            >
                <Routes>
                    <Route
                        path="/painel/options"
                        element={<AdminOptions />}
                    />
                    <Route
                        path="/painel/options/new"
                        element={<AdminOptionForm />}
                    />
                    <Route
                        path="/painel/options/:id/edit"
                        element={<AdminOptionForm />}
                    />
                </Routes>
            </PanelStoreContext.Provider>
        </MemoryRouter>
    )

const type = (label: string | RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
    vi.mocked(listOptionGroups).mockResolvedValue([GROUP])
    vi.mocked(listStoreProducts).mockResolvedValue(PRODUCTS)
})

describe('lista de adicionais', () => {
    it('mostra a regra, os produtos e o preço, e desliga só a opção em falta', async () => {
        vi.mocked(setOptionAvailability).mockResolvedValue({
            ...GROUP,
            options: [
                { ...GROUP.options[0], isAvailable: false },
                GROUP.options[1],
            ],
        })
        renderPanel()
        expect(
            await screen.findByText('Opcional · até 2 · Em 1 produto')
        ).toBeTruthy()
        expect(screen.getByText('+ R$ 2,50')).toBeTruthy()

        const granola = screen.getByRole('switch', {
            name: 'Granola disponível',
        })
        fireEvent.click(granola)
        await waitFor(() =>
            expect(granola.getAttribute('aria-checked')).toBe('false')
        )
        expect(setOptionAvailability).toHaveBeenCalledWith('g1', 'o1', false)
        expect(updateOptionGroup).not.toHaveBeenCalled()
    })

    it('excluir pergunta antes', async () => {
        vi.mocked(deleteOptionGroup).mockResolvedValue()
        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
        renderPanel()
        await screen.findByText('Complementos')
        click('Excluir Complementos')
        expect(deleteOptionGroup).not.toHaveBeenCalled()

        confirm.mockReturnValueOnce(true)
        click('Excluir Complementos')
        expect(await screen.findByText(/Nenhum grupo ainda/)).toBeTruthy()
        expect(deleteOptionGroup).toHaveBeenCalledWith('g1')
    })
})

describe('formulário de adicionais', () => {
    it('cria um grupo com as opções na ordem escolhida e os produtos marcados', async () => {
        vi.mocked(createOptionGroup).mockResolvedValue(GROUP)
        renderPanel('/painel/options/new')
        await screen.findByLabelText('Nome do grupo')
        type('Nome do grupo', ' Tamanho ')
        type(/Mínimo de escolhas/, '1')
        expect(screen.getByText('Obrigatório · escolha 1')).toBeTruthy()

        type('Nome da opção 1', '500 ml')
        type('Preço da opção 1 (R$)', '5.5')
        click('Adicionar opção')
        // preço vazio: não muda o valor
        type('Nome da opção 2', '300 ml')
        click('Subir 300 ml')
        fireEvent.click(screen.getByLabelText('Açaí'))
        click('Salvar grupo')

        await waitFor(() =>
            expect(createOptionGroup).toHaveBeenCalledWith(
                {
                    name: 'Tamanho',
                    minChoices: 1,
                    maxChoices: 1,
                    options: [
                        { name: '300 ml', price: 0, isAvailable: true },
                        { name: '500 ml', price: 5.5, isAvailable: true },
                    ],
                    productIds: ['p1'],
                },
                's1'
            )
        )
        // volta para a lista
        expect(await screen.findByText('Novo grupo')).toBeTruthy()
    })

    it('ao editar, as opções que ficam mantêm o id', async () => {
        vi.mocked(updateOptionGroup).mockResolvedValue(GROUP)
        renderPanel('/painel/options/g1/edit')
        expect(await screen.findByDisplayValue('Complementos')).toBeTruthy()
        click('Remover Granola')
        type('Nome da opção 1', 'Banana prata')
        type('Máximo de escolhas', '1')
        click('Marcar todos')
        click('Salvar grupo')

        await waitFor(() =>
            expect(updateOptionGroup).toHaveBeenCalledWith('g1', {
                name: 'Complementos',
                minChoices: 0,
                maxChoices: 1,
                options: [
                    {
                        id: 'o2',
                        name: 'Banana prata',
                        price: 0,
                        isAvailable: true,
                    },
                ],
                productIds: ['p1', 'p2'],
            })
        )
    })

    it('o motivo da recusa aparece no campo certo e nada se perde', async () => {
        const error = vi.spyOn(toast, 'error')
        vi.mocked(updateOptionGroup).mockRejectedValue(
            new ApiError(400, 'VALIDATION_ERROR', 'Dados inválidos.', {
                'options.1.name': 'Informe o nome.',
            })
        )
        renderPanel('/painel/options/g1/edit')
        await screen.findByDisplayValue('Complementos')
        click('Salvar grupo')

        expect(await screen.findByText('Informe o nome.')).toBeTruthy()
        expect(
            screen
                .getByLabelText('Nome da opção 2')
                .getAttribute('aria-invalid')
        ).toBe('true')
        expect(
            screen
                .getByLabelText('Nome da opção 1')
                .getAttribute('aria-invalid')
        ).toBe('false')
        expect(error).toHaveBeenCalledWith('Informe o nome.')
        expect(screen.getByDisplayValue('Granola')).toBeTruthy()
    })

    it('grupo excluído ou de outra loja: avisa', async () => {
        renderPanel('/painel/options/outro/edit')
        expect(await screen.findByText('Grupo não encontrado')).toBeTruthy()
    })
})

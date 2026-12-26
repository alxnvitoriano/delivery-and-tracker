import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type {
    CartItem,
    ChosenOption,
    Product,
    ProductStore,
    Quote,
} from '../types'
import { cartItemKey, cartLineKey, itemPrice } from '../utils/productOptions'
import {
    CartContext,
    MAX_ITEM_QUANTITY,
    type PendingStoreSwitch,
} from './useCart'

const CART_KEY = 'app_cart'

// Um carrinho salvo por uma versão antiga (produtos de exemplo com _id, ou de
// antes das lojas, sem a loja do produto) ou corrompido não pode quebrar a
// loja: itens fora do formato atual saem.
const isCartItem = (value: unknown): value is CartItem => {
    if (typeof value !== 'object' || value === null) return false
    const { product, quantity } = value as Partial<CartItem>
    return (
        typeof product?.id === 'string' &&
        typeof product.price === 'number' &&
        typeof product.store?.id === 'string' &&
        typeof product.store.slug === 'string' &&
        typeof quantity === 'number' &&
        Number.isInteger(quantity) &&
        quantity > 0
    )
}

const isOption = (value: unknown): value is ChosenOption => {
    if (typeof value !== 'object' || value === null) return false
    const { id, groupName, name, price } = value as Partial<ChosenOption>
    return (
        typeof id === 'string' &&
        typeof groupName === 'string' &&
        typeof name === 'string' &&
        typeof price === 'number'
    )
}

// O carrinho salvo antes dos adicionais continua valendo, sem nenhum
const withOptions = (item: CartItem): CartItem => ({
    ...item,
    product: {
        ...item.product,
        optionGroups: Array.isArray(item.product.optionGroups)
            ? item.product.optionGroups
            : [],
    },
    options: Array.isArray(item.options) ? item.options.filter(isOption) : [],
})

const loadCart = (): CartItem[] => {
    try {
        const saved: unknown = JSON.parse(
            localStorage.getItem(CART_KEY) ?? '[]'
        )
        if (!Array.isArray(saved)) return []
        // o carrinho é de uma loja só: fica a loja do primeiro item
        const items = saved.filter(isCartItem).map(withOptions)
        const storeId = items[0]?.product.store.id
        return items.filter((item) => item.product.store.id === storeId)
    } catch {
        return []
    }
}

// as mesmas opções, sem mudança de nome nem de preço na loja
const sameOptions = (a: ChosenOption[], b: ChosenOption[]) =>
    a.length === b.length &&
    a.every(
        (option, i) =>
            option.id === b[i].id &&
            option.name === b[i].name &&
            option.groupName === b[i].groupName &&
            option.price === b[i].price
    )

const atMost = (quantity: number) => Math.min(quantity, MAX_ITEM_QUANTITY)

export function CartProvider({ children }: { children: ReactNode }) {
    const [items, setItems] = useState<CartItem[]>(loadCart)

    const [isCartOpen, setIsCartOpen] = useState(false)
    // produto de outra loja esperando o cliente decidir se esvazia o carrinho
    const [pendingStoreSwitch, setPendingStoreSwitch] =
        useState<PendingStoreSwitch | null>(null)

    const cartStore: ProductStore | null = items[0]?.product.store ?? null

    useEffect(() => {
        localStorage.setItem(CART_KEY, JSON.stringify(items))
    }, [items])

    // com adicionais diferentes, o mesmo produto é outro item
    const putInCart = (
        product: Product,
        quantity: number,
        options: ChosenOption[]
    ) => {
        const key = cartLineKey(product.id, options)
        setItems((prev) => {
            const existing = prev.find((item) => cartItemKey(item) === key)
            if (existing) {
                return prev.map((item) =>
                    cartItemKey(item) === key
                        ? {
                              ...item,
                              quantity: atMost(item.quantity + quantity),
                          }
                        : item
                )
            }
            return [...prev, { product, quantity, options }]
        })
        setIsCartOpen(true)
    }

    // O carrinho é de uma loja só (o pedido sai de uma loja, com a entrega
    // dela). Produto de outra loja pede antes para esvaziar o carrinho.
    const addToCart = (
        product: Product,
        quantity = 1,
        options: ChosenOption[] = []
    ) => {
        if (cartStore && cartStore.id !== product.store.id) {
            setPendingStoreSwitch({
                from: cartStore,
                product,
                quantity,
                options,
            })
            return
        }
        putInCart(product, quantity, options)
    }

    const confirmStoreSwitch = () => {
        if (!pendingStoreSwitch) return
        const { product, quantity, options } = pendingStoreSwitch
        setPendingStoreSwitch(null)
        setItems([{ product, quantity, options }])
        setIsCartOpen(true)
    }

    const cancelStoreSwitch = useCallback(() => setPendingStoreSwitch(null), [])

    const removeFromCart = (key: string) => {
        setItems((prev) => prev.filter((item) => cartItemKey(item) !== key))
    }
    const updateQuantity = (key: string, quantity: number) => {
        if (quantity <= 0) {
            removeFromCart(key)
            return
        }
        setItems((prev) =>
            prev.map((item) =>
                cartItemKey(item) === key
                    ? { ...item, quantity: atMost(quantity) }
                    : item
            )
        )
    }

    // estável entre renders: a página de pedidos usa como dependência de efeito
    const clearCart = useCallback(() => {
        setItems([])
        setIsCartOpen(false)
    }, [])

    // O carrinho guarda o produto como estava quando foi adicionado. A cotação
    // traz os valores atuais do catálogo; sem mudança, o estado fica igual.
    const syncWithQuote = useCallback((quote: Quote) => {
        const latest = new Map(
            quote.items.map((line) => [
                cartLineKey(line.productId, line.options),
                line,
            ])
        )
        setItems((prev) => {
            let changed = false
            const next = prev.map((item) => {
                const fresh = latest.get(cartItemKey(item))
                const { product } = item
                if (
                    !fresh ||
                    (product.price === fresh.basePrice &&
                        product.name === fresh.name &&
                        product.image === fresh.image &&
                        product.unit === fresh.unit &&
                        sameOptions(item.options, fresh.options))
                ) {
                    return item
                }
                changed = true
                const { basePrice: price, name, image, unit, options } = fresh
                return {
                    ...item,
                    options,
                    product: { ...product, price, name, image, unit },
                }
            })
            return changed ? next : prev
        })
    }, [])

    const cartCount = items.reduce((sum, item) => sum + item.quantity, 0)
    const cartTotal = items.reduce(
        (sum, item) => sum + itemPrice(item) * item.quantity,
        0
    )

    return (
        <CartContext.Provider
            value={{
                items,
                cartStore,
                addToCart,
                pendingStoreSwitch,
                confirmStoreSwitch,
                cancelStoreSwitch,
                removeFromCart,
                clearCart,
                syncWithQuote,
                cartCount,
                cartTotal,
                isCartOpen,
                setIsCartOpen,
                updateQuantity,
            }}
        >
            {children}
        </CartContext.Provider>
    )
}

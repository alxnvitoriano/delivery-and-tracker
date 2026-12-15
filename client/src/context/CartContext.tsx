import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { CartItem, Product, Quote } from '../types'
import { CartContext } from './useCart'

const CART_KEY = 'app_cart'

// Um carrinho salvo por uma versão antiga (produtos de exemplo com _id) ou
// corrompido não pode quebrar a loja: itens fora do formato atual saem.
const isCartItem = (value: unknown): value is CartItem => {
    if (typeof value !== 'object' || value === null) return false
    const { product, quantity } = value as Partial<CartItem>
    return (
        typeof product?.id === 'string' &&
        typeof product.price === 'number' &&
        typeof quantity === 'number' &&
        Number.isInteger(quantity) &&
        quantity > 0
    )
}

const loadCart = (): CartItem[] => {
    try {
        const saved: unknown = JSON.parse(
            localStorage.getItem(CART_KEY) ?? '[]'
        )
        return Array.isArray(saved) ? saved.filter(isCartItem) : []
    } catch {
        return []
    }
}

export function CartProvider({ children }: { children: ReactNode }) {
    const [items, setItems] = useState<CartItem[]>(loadCart)

    const [isCartOpen, setIsCartOpen] = useState(false)

    useEffect(() => {
        localStorage.setItem(CART_KEY, JSON.stringify(items))
    }, [items])

    const addToCart = (product: Product, quantity = 1) => {
        setItems((prev) => {
            const existing = prev.find((item) => item.product.id === product.id)
            if (existing) {
                return prev.map((item) =>
                    item.product.id === product.id
                        ? { ...item, quantity: item.quantity + quantity }
                        : item
                )
            }
            return [...prev, { product, quantity }]
        })
        setIsCartOpen(true)
    }

    const removeFromCart = (productId: string) => {
        setItems((prev) => prev.filter((item) => item.product.id !== productId))
    }
    const updateQuantity = (productId: string, quantity: number) => {
        if (quantity <= 0) {
            removeFromCart(productId)
            return
        }
        setItems((prev) =>
            prev.map((item) =>
                item.product.id === productId ? { ...item, quantity } : item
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
        const latest = new Map(quote.items.map((line) => [line.productId, line]))
        setItems((prev) => {
            let changed = false
            const next = prev.map((item) => {
                const fresh = latest.get(item.product.id)
                const { product } = item
                if (
                    !fresh ||
                    (product.price === fresh.price &&
                        product.stock === fresh.stock &&
                        product.name === fresh.name &&
                        product.image === fresh.image &&
                        product.unit === fresh.unit)
                ) {
                    return item
                }
                changed = true
                const { price, stock, name, image, unit } = fresh
                return { ...item, product: { ...product, price, stock, name, image, unit } }
            })
            return changed ? next : prev
        })
    }, [])

    const cartCount = items.reduce((sum, item) => sum + item.quantity, 0)
    const cartTotal = items.reduce(
        (sum, item) => sum + item.product.price * item.quantity,
        0
    )

    return (
        <CartContext.Provider
            value={{
                items,
                addToCart,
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

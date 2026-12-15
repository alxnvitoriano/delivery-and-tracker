import { createContext, useContext } from "react";
import type { CartItem, Product, Quote } from "../types";

// Fica fora do CartContext.tsx para que aquele arquivo exporte só o
// componente (exigência do Fast Refresh / react-refresh/only-export-components).
export interface CartContextType {
  items: CartItem[];
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  // traz para o carrinho salvo os preços e estoques atuais de uma cotação
  syncWithQuote: (quote: Quote) => void;
  cartCount: number;
  cartTotal: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
}

export const CartContext = createContext<CartContextType | undefined>(
  undefined,
);

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
}

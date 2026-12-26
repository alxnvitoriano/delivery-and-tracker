import { createContext, useContext } from "react";
import type {
  CartItem,
  ChosenOption,
  Product,
  ProductStore,
  Quote,
} from "../types";

// máximo de unidades de um item por pedido (o mesmo da API)
export const MAX_ITEM_QUANTITY = 99;

// produto de outra loja: o cliente escolhe se esvazia o carrinho para ele
export interface PendingStoreSwitch {
  from: ProductStore;
  product: Product;
  quantity: number;
  options: ChosenOption[];
}

// Fica fora do CartContext.tsx para que aquele arquivo exporte só o
// componente (exigência do Fast Refresh / react-refresh/only-export-components).
export interface CartContextType {
  items: CartItem[];
  // a loja dos itens; null com o carrinho vazio
  cartStore: ProductStore | null;
  // de outra loja, não entra: abre a pergunta de trocar de loja
  addToCart: (
    product: Product,
    quantity?: number,
    options?: ChosenOption[],
  ) => void;
  pendingStoreSwitch: PendingStoreSwitch | null;
  // esvazia o carrinho e põe o produto que estava esperando
  confirmStoreSwitch: () => void;
  cancelStoreSwitch: () => void;
  // key: a de cartItemKey (produto + adicionais)
  removeFromCart: (key: string) => void;
  updateQuantity: (key: string, quantity: number) => void;
  clearCart: () => void;
  // traz para o carrinho salvo os preços atuais de uma cotação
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

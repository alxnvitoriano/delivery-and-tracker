import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useCart } from "../context/useCart";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  MinusIcon,
  PlusIcon,
  ShoppingBagIcon,
  TrashIcon,
  XIcon,
} from "lucide-react";
import { useCartStore } from "../hooks/useCartStore";
import { ApiError } from "../services/api";
import { PLATFORM_FEE, deliveryFeeFor, formatPrice } from "../utils/pricing";
import { cartItemKey, itemPrice } from "../utils/productOptions";
import ItemOptions from "./ItemOptions";

const CartSidebar = () => {
  const {
    items,
    cartStore,
    updateQuantity,
    removeFromCart,
    cartTotal,
    isCartOpen,
    setIsCartOpen,
  } = useCart();

  const navigate = useNavigate();
  const { user } = useAuth();
  // só clientes fazem pedidos; sem login, o checkout leva ao login
  const isCustomer = !user || user.role === "CLIENTE";
  // taxa, entrega grátis, mínimo e aberta/fechada: da loja, como estão agora
  const { store, error: storeError } = useCartStore(
    isCartOpen && items.length > 0,
  );

  if (!isCartOpen) return null;

  const storeGone = storeError instanceof ApiError && storeError.status === 404;
  const deliveryFee = store ? deliveryFeeFor(cartTotal, store) : null;
  const grandTotal = cartTotal + (deliveryFee ?? 0) + PLATFORM_FEE;
  const missingForMinimum = store ? store.minOrder - cartTotal : 0;
  // o que impede de seguir para o pagamento, na ordem em que o cliente resolve
  const blocker = storeGone
    ? "Esta loja saiu da vitrine. Esvazie o carrinho para pedir em outra."
    : store && !store.isOpen
      ? `${store.name} está fechada agora. Volte mais tarde.`
      : store && missingForMinimum > 0
        ? `Faltam ${formatPrice(missingForMinimum)} para o pedido mínimo de ${formatPrice(store.minOrder)}.`
        : null;
  const canCheckout = isCustomer && blocker === null;

  return (
    <>
      {/* OVERLAY */}
      <div
        onClick={() => setIsCartOpen(false)}
        className="fixed inset-0 bg-black/40 z-5 transition-opacity"
      />

      {/* SIDEBAR */}
      <div
        className="fixed right-0 top-0 h-full w-fll max-w-md bg-white z-50
     shadow-2xl flex flex-col animate-slide-in-right"
      >
        {/* HEADER */}
        <div className="flex items-center justify-between p-5 border-b border-app-border">
          <div className="flex items-center gap-2">
            <ShoppingBagIcon className="size-5" />
            <h2 className="text-lg font-medium">Seu carrinho</h2>
            <span className="px-2 py-0.5 text-xs font-semibold bg-app-cream rounded-full">
              {items.length} {items.length === 1 ? "item" : "itens"}
            </span>
            <button
              type="button"
              onClick={() => setIsCartOpen(false)}
              aria-label="Fechar carrinho"
              className="p-2 rounded-xl hover:bg-app-cream transition-colors"
            >
              <XIcon className="size-5" />
            </button>
          </div>
        </div>
        {cartStore && (
          <p className="px-5 pt-4 text-sm text-app-text-light">
            Pedido em{" "}
            <Link
              to={`/lojas/${cartStore.slug}`}
              onClick={() => setIsCartOpen(false)}
              className="font-semibold text-app-green hover:underline"
            >
              {cartStore.name}
            </Link>
          </p>
        )}
        {/* ITEMS */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <ShoppingBagIcon className="size-16 text-app-border mb-4 " />
              <h3 className="text-lg font-medium mb-1">
                Seu carrinho está vázio
              </h3>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={cartItemKey(item)}
                className="flex gap-3 bg-app-cream/60 rounded-xl p-3"
              >
                <img
                  src={item.product.image}
                  alt={item.product.name}
                  className="size-16 rounded-lg object-cover shrink-0"
                />
                <div className="flex-1 min-w-0">
                  {/* leva ao produto: é lá que se trocam os adicionais */}
                  <h4 className="text-sm font-semibold truncate">
                    <Link
                      to={`/products/${item.product.id}`}
                      onClick={() => setIsCartOpen(false)}
                      className="hover:underline"
                    >
                      {item.product.name}
                    </Link>
                  </h4>
                  <ItemOptions options={item.options} showPrices />
                  <p className="text-xs text-app-text-light">
                    {formatPrice(itemPrice(item))} / {item.product.unit}
                  </p>
                  <div className="flex items-center justify-between mt-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateQuantity(cartItemKey(item), item.quantity - 1)
                        }
                        aria-label={`Tirar uma unidade de ${item.product.name}`}
                        className="size-7 rounded-lg bg-white border border-app-border flex-center"
                      >
                        <MinusIcon className="size-3" />
                      </button>

                      <span className="text-sm font-semibold w-6 text-center">
                        {item.quantity}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          updateQuantity(cartItemKey(item), item.quantity + 1)
                        }
                        aria-label={`Pôr mais uma unidade de ${item.product.name}`}
                        className="size-7 rounded-lg bg-white border border-app-border flex-center"
                      >
                        <PlusIcon className="size-3" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold whitespace-nowrap">
                        {formatPrice(itemPrice(item) * item.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeFromCart(cartItemKey(item))}
                        aria-label={`Remover ${item.product.name} do carrinho`}
                        className="p-1 text-app-text-light hover:text-app-erro transition-colors"
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
        {/* FOOTER */}
        {items.length > 0 && (
          <div className="p-5 border-t border-app-border space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-app-text-light">Subtotal</span>
              <span className="font-medium">{formatPrice(cartTotal)}</span>
            </div>

            <div className="flex justify-between text-sm">
              <span className="text-app-text-light">Entrega</span>
              <span className="font-medium">
                {deliveryFee === null ? (
                  "—"
                ) : deliveryFee === 0 ? (
                  <span className="text-app-success">Grátis</span>
                ) : (
                  formatPrice(deliveryFee)
                )}
              </span>
            </div>

            {store?.freeDeliveryAbove != null && deliveryFee !== 0 && (
              <p className="text-xs text-app-text-light text-center">
                Entrega grátis para pedidos acima de{" "}
                {formatPrice(store.freeDeliveryAbove)}!
              </p>
            )}

            <div className="flex justify-between text-sm">
              <span className="text-app-text-light">Taxa de serviço</span>
              <span className="font-medium">{formatPrice(PLATFORM_FEE)}</span>
            </div>

            <div className="flex justify-between text-base font-semibold border-t border-app-border pt-3">
              <span className="">Total</span>
              <span>{formatPrice(grandTotal)}</span>
            </div>
            {blocker && (
              <p
                role="alert"
                className="flex items-start gap-1.5 rounded-xl bg-amber-50 p-3 text-xs text-amber-800"
              >
                <AlertTriangleIcon className="size-4 shrink-0" />
                {blocker}
              </p>
            )}
            {!isCustomer && (
              <p className="text-xs text-app-text-light text-center">
                Pedidos são feitos com uma conta de cliente.
              </p>
            )}
            <button
              type="button"
              disabled={!canCheckout}
              onClick={() => {
                setIsCartOpen(false);
                navigate("/checkout");
                window.scrollTo(0, 0);
              }}
              className="w-full py-3 bg-app-orange text-white font-semibold rounded-xl
            hover:bg-app-orange-dark transition-colors flex-center gap-2 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
            >
              Ir para o pagamento <ArrowRightIcon className="size-4" />
            </button>
          </div>
        )}
      </div>
    </>
  );
};

export default CartSidebar;

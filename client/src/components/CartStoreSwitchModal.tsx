import { useCart } from '../context/useCart'
import Modal from './Modal'

// Produto de outra loja: o pedido sai de uma loja só, então o cliente escolhe
// entre esvaziar o carrinho e começar na loja nova ou continuar como está.
const CartStoreSwitchModal = () => {
    const { pendingStoreSwitch, confirmStoreSwitch, cancelStoreSwitch } =
        useCart()
    if (!pendingStoreSwitch) return null

    const { from, product } = pendingStoreSwitch
    return (
        <Modal
            title="Trocar de loja?"
            onClose={cancelStoreSwitch}
        >
            <p className="text-app-text text-sm">
                Seu carrinho tem itens de <strong>{from.name}</strong>. Cada
                pedido é de uma loja só.
            </p>
            <p className="text-app-text mt-2 text-sm">
                Esvaziar o carrinho e começar um pedido em{' '}
                <strong>{product.store.name}</strong> com {product.name}?
            </p>
            <div className="mt-6 flex justify-end gap-2">
                <button
                    type="button"
                    onClick={cancelStoreSwitch}
                    className="border-app-border hover:bg-app-cream rounded-xl border px-4 py-2 text-sm font-medium transition-colors"
                >
                    Manter o carrinho
                </button>
                <button
                    type="button"
                    onClick={confirmStoreSwitch}
                    className="bg-app-orange hover:bg-app-orange-dark rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors"
                >
                    Esvaziar e adicionar
                </button>
            </div>
        </Modal>
    )
}

export default CartStoreSwitchModal

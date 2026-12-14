import { useNavigate } from 'react-router-dom'
import type { Product } from '../types'
import { Plus, StarIcon } from 'lucide-react'
import { useCart } from '../context/useCart'

interface Props {
    product: Product
}

const ProductCard = ({ product }: Props) => {
    const currency = import.meta.env.VITE_CURRENCY_SYMBOL || 'R$'

    const { addToCart } = useCart()
    const navigate = useNavigate()

    return (
        <div
            className="group animate-fade-in cursor-pointer overflow-hidden rounded-2xl bg-white shadow transition-all duration-300 hover:shadow-md"
            onClick={() => navigate(`/products/${product.id}`)}
        >
            {/* IMG */}
            <div className="relative aspect-square overflow-hidden">
                <img
                    src={product.image}
                    alt={product.name}
                    loading="lazy"
                    className="h-full w-full object-cover p-4 transition-all duration-300 group-hover:p-2"
                />
                {/* BADGES */}
                <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                    {product.discount > 0 && (
                        <span className="bg-app-orange rounded-full px-2 py-0.5 text-[10px] font-semibold text-white uppercase">
                            {product.discount}% OFF
                        </span>
                    )}
                </div>
            </div>
            {/* INFO */}
            <div className="p-3.5 text-zinc-700">
                <h3 className="mb-1.5 line-clamp-2 text-sm leading-snug">
                    {product.name}
                </h3>
                {/* RATING */}
                {product.rating > 0 && (
                    <div className="mb-2 flex items-center gap-1">
                        <StarIcon className="text-app-warning fill-app-warning size-3" />
                        <span className="text-app-text text-xs font-medium">
                            {product.rating}
                        </span>
                        <span className="text-app-text-light text-xs">
                            ({product.reviewCount})
                        </span>
                    </div>
                )}

                {/* PRICE & ADD */}
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1 truncate">
                        <span className="text-base font-medium">
                            {currency}
                            {product.price.toFixed(2)}
                        </span>
                        <span className="text-app-text-light block text-xs">
                            /{product.unit}
                        </span>
                        {product.originalPrice !== null && (
                            <span className="text-app-text-light ml-1.5 text-xs line-through">
                                {currency}
                                {product.originalPrice.toFixed(2)}
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        aria-label={`Adicionar ${product.name} ao carrinho`}
                        onClick={(e) => {
                            e.stopPropagation()
                            addToCart(product)
                        }}
                        className="bg-app-orange flex-center hover:bg-app-orange-dark size-7 shrink-0 rounded-full text-white transition-colors active:scale-95"
                    >
                        <Plus className="size-3.5" />
                    </button>
                </div>
            </div>
        </div>
    )
}

export default ProductCard

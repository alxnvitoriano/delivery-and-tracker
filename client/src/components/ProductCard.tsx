import { Link, useNavigate } from 'react-router-dom'
import type { Product } from '../types'
import { Plus, StarIcon } from 'lucide-react'
import { useCart } from '../context/useCart'
import { formatPrice } from '../utils/pricing'
import { formatRating } from '../utils/rating'

interface Props {
    product: Product
}

const ProductCard = ({ product }: Props) => {
    const { addToCart } = useCart()
    const navigate = useNavigate()
    // loja fechada: o produto aparece, mas não entra no carrinho
    const storeOpen = product.store.isOpen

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
                <h3 className="line-clamp-2 text-sm leading-snug">
                    {product.name}
                </h3>
                <Link
                    to={`/lojas/${product.store.slug}`}
                    onClick={(e) => e.stopPropagation()}
                    className="text-app-text-light hover:text-app-green mb-1.5 block truncate text-xs hover:underline"
                >
                    {product.store.name}
                    {!storeOpen && ' · fechada'}
                </Link>
                {/* RATING */}
                {product.rating > 0 && (
                    <div className="mb-2 flex items-center gap-1">
                        <StarIcon className="text-app-warning fill-app-warning size-3" />
                        <span className="text-app-text text-xs font-medium">
                            {formatRating(product.rating)}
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
                            {formatPrice(product.price)}
                        </span>
                        <span className="text-app-text-light block text-xs">
                            /{product.unit}
                        </span>
                        {product.originalPrice !== null && (
                            <span className="text-app-text-light ml-1.5 text-xs line-through">
                                {formatPrice(product.originalPrice)}
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        aria-label={
                            storeOpen
                                ? `Adicionar ${product.name} ao carrinho`
                                : `${product.store.name} está fechada agora`
                        }
                        title={storeOpen ? undefined : 'Loja fechada agora'}
                        disabled={!storeOpen}
                        onClick={(e) => {
                            e.stopPropagation()
                            addToCart(product)
                        }}
                        className="bg-app-orange flex-center hover:bg-app-orange-dark size-7 shrink-0 rounded-full text-white transition-colors active:scale-95 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:active:scale-100"
                    >
                        <Plus className="size-3.5" />
                    </button>
                </div>
            </div>
        </div>
    )
}

export default ProductCard

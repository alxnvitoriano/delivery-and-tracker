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
            className="group animate-fade-in flex cursor-pointer flex-col overflow-hidden rounded-2xl bg-white shadow transition-all duration-300 hover:shadow-md"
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
            <div className="flex flex-1 flex-col p-3.5 text-zinc-700">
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

                {/* PRICE & ADD: no rodapé, alinhado entre os cartões da mesma linha */}
                <div className="mt-auto flex items-end justify-between gap-1">
                    <div className="min-w-0">
                        {/* em linha própria: ao lado do preço não cabe em cartão estreito */}
                        {product.originalPrice !== null && (
                            <span className="text-app-text-light block text-xs line-through">
                                {formatPrice(product.originalPrice)}
                            </span>
                        )}
                        <div className="flex flex-wrap items-center gap-x-1">
                            <span className="text-base font-medium whitespace-nowrap">
                                {formatPrice(product.price)}
                            </span>
                            <span className="text-app-text-light text-xs">
                                /{product.unit}
                            </span>
                        </div>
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

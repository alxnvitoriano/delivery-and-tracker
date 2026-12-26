import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
    ArrowLeftIcon,
    ArrowRightIcon,
    EyeOffIcon,
    HomeIcon,
    LeafIcon,
    MinusIcon,
    PackageXIcon,
    PlusIcon,
    ShoppingCartIcon,
    StarIcon,
} from 'lucide-react'
import type { Product } from '../types'
import { useAuth } from '../context/useAuth'
import { MAX_ITEM_QUANTITY, useCart } from '../context/useCart'
import ProductCard from '../components/ProductCard'
import ProductOptionsPicker from '../components/ProductOptionsPicker'
import ProductReviewsSection from '../components/ProductReviewsSection'
import StarRating from '../components/StarRating'
import Loading from '../components/Loading'
import LoadError from '../components/LoadError'
import { useRemoteData } from '../hooks/useRemoteData'
import { ApiError, errorMessage } from '../services/api'
import { getProduct, listProducts } from '../services/products'
import { listProductReviews } from '../services/reviews'
import { getCategoryName } from '../utils/categories'
import { formatPrice } from '../utils/pricing'
import {
    canChooseOptions,
    cartItemKey,
    chosenOptions,
    displayPrice,
    missingChoice,
    optionGroupElementId,
    unitPrice,
} from '../utils/productOptions'
import { formatRating, formatReviewCount } from '../utils/rating'

const RELATED_COUNT = 5

const ProductsPage = () => {
    const { id = '' } = useParams()
    const { status, user } = useAuth()
    // Espera a sessão salva voltar antes de buscar: o ADMIN que recarrega a
    // página de um produto oculto precisa enviar o token. Entrar ou sair da
    // conta busca o produto de novo.
    const {
        data: product,
        error,
        loading,
        reload,
    } = useRemoteData(
        status === 'loading' ? null : `product:${id}:${user?.role ?? ''}`,
        (signal) => getProduct(id, signal)
    )

    useEffect(() => {
        window.scrollTo(0, 0)
    }, [id])

    if (status === 'loading' || loading) return <Loading />

    if (error instanceof ApiError && error.status === 404) {
        return (
            <div className="px-4 py-20 text-center">
                <PackageXIcon className="text-app-border mx-auto mb-4 size-16" />
                <h1 className="text-app-green mb-2 text-xl font-semibold">
                    Produto não encontrado
                </h1>
                <p className="text-app-text-light mb-5 text-sm">
                    Ele pode ter saído da loja ou o link está incorreto.
                </p>
                <Link
                    to="/products"
                    className="bg-app-green hover:bg-app-green-light inline-block rounded-xl px-5 py-2 text-sm font-medium text-white transition-colors"
                >
                    Ver todos os produtos
                </Link>
            </div>
        )
    }

    if (error !== undefined || !product) {
        return (
            <LoadError
                title="Não foi possível carregar o produto"
                message={errorMessage(error)}
                onRetry={reload}
            />
        )
    }

    // a key zera a quantidade e os adicionais escolhidos ao trocar de produto
    return (
        <ProductDetails
            key={product.id}
            product={product}
        />
    )
}

function ProductDetails({ product }: { product: Product }) {
    const navigate = useNavigate()
    const { items, addToCart, updateQuantity, removeFromCart } = useCart()
    // quantidade escolhida antes de ir ao carrinho
    const [localQuantity, setLocalQuantity] = useState(1)

    // adicionais escolhidos, e o grupo em que ainda falta escolher
    const { optionGroups } = product
    const hasOptions = optionGroups.length > 0
    const [optionIds, setOptionIds] = useState<string[]>([])
    const [choiceProblem, setChoiceProblem] =
        useState<ReturnType<typeof missingChoice>>(null)
    const options = chosenOptions(optionGroups, optionIds)
    const shownPrice = displayPrice(product)
    const canOrder = product.isAvailable && canChooseOptions(optionGroups)

    // mais produtos da mesma loja (o carrinho é de uma loja só); se falharem,
    // a seção só não aparece
    const related = useRemoteData(`related:${product.storeId}`, (signal) =>
        listProducts(
            {
                storeId: product.storeId,
                available: true,
                limit: RELATED_COUNT + 1,
            },
            signal
        )
    )
    const relatedProducts = (related.data?.items ?? [])
        .filter((p) => p.id !== product.id)
        .slice(0, RELATED_COUNT)

    // avaliações do produto e a nota da loja, que vem na mesma resposta
    const [reviewsPage, setReviewsPage] = useState(1)
    const reviews = useRemoteData(
        `reviews:${product.id}:${reviewsPage}`,
        (signal) => listProductReviews(product.id, reviewsPage, signal)
    )
    // ao mudar de página, a anterior fica até a nova chegar
    const shownReviews = reviews.data ?? reviews.lastData
    const storeRating = shownReviews?.store

    // com adicionais, cada escolha é um item novo: a quantidade daqui é a que
    // vai entrar, e a do que já está no carrinho muda no próprio carrinho
    const cartItem = hasOptions
        ? undefined
        : items.find((item) => cartItemKey(item) === product.id)
    const inCart = !!cartItem
    const displayQuantity = inCart ? cartItem.quantity : localQuantity
    // loja fechada: dá para ver, não para pedir
    const storeOpen = product.store.isOpen

    const handleMinus = () => {
        if (inCart) {
            if (cartItem.quantity > 1)
                updateQuantity(product.id, cartItem.quantity - 1)
            else removeFromCart(product.id)
        } else {
            setLocalQuantity(Math.max(1, localQuantity - 1))
        }
    }

    const handlePlus = () => {
        if (inCart) updateQuantity(product.id, cartItem.quantity + 1)
        else setLocalQuantity(localQuantity + 1)
    }

    const handleAdd = () => {
        if (inCart) return
        const missing = missingChoice(optionGroups, optionIds)
        setChoiceProblem(missing)
        if (missing) {
            // o foco leva a tela até o grupo
            document
                .getElementById(optionGroupElementId(missing.groupId))
                ?.focus()
            return
        }
        addToCart(product, localQuantity, options)
    }

    // em tela estreita, o preço desce inteiro para a segunda linha
    const addLabel = hasOptions ? (
        <span className="flex flex-wrap justify-center gap-x-2">
            <span>Adicionar</span>{' '}
            <span className="whitespace-nowrap">
                {formatPrice(unitPrice(product.price, options) * localQuantity)}
            </span>
        </span>
    ) : (
        'Adicionar ao carrinho'
    )

    const categoryName = getCategoryName(product.category)
    const categoryLink = `/products?category=${encodeURIComponent(product.category)}`

    return (
        <div className="min-h-screen">
            <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                {/* BREADCRUMB */}
                <nav
                    aria-label="Navegação estrutural"
                    className="text-app-text-light mb-4 flex items-center gap-2 text-sm"
                >
                    <Link
                        to="/"
                        aria-label="Início"
                        className="hover:text-app-green transition-colors"
                    >
                        <HomeIcon className="size-4" />
                    </Link>
                    <span>/</span>
                    <Link
                        to="/products"
                        className="hover:text-app-green transition-colors"
                    >
                        Produtos
                    </Link>
                    <span>/</span>
                    <Link
                        to={categoryLink}
                        className="hover:text-app-green transition-colors"
                    >
                        {categoryName}
                    </Link>
                    <span>/</span>
                    <span className="text-app-green max-w-[200px] truncate font-medium">
                        {product.name}
                    </span>
                </nav>
                {/* BACK BUTTON */}
                <button
                    type="button"
                    onClick={() => navigate(-1)}
                    className="text-app-text-light hover:text-app-green mb-6 flex items-center gap-1.5 text-sm transition-colors"
                >
                    <ArrowLeftIcon className="size-4" /> Voltar
                </button>
                {/* só o ADMIN chega a ver um produto oculto */}
                {!product.isActive && (
                    <p
                        role="status"
                        className="mb-4 flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-3 text-sm text-zinc-600"
                    >
                        <EyeOffIcon className="size-4 shrink-0" />
                        Produto oculto: os clientes não o veem na loja.
                    </p>
                )}
                {/* PRODUCT INFO SECTION */}
                <div className="overflow-hidden rounded-2xl bg-white/50">
                    <div className="grid gap-0 md:grid-cols-2">
                        {/* LEFT SIDE - IMG */}
                        <div className="flex-center relative min-h-[320px] p-8 md:min-h-[480px] md:p-12">
                            <img
                                src={product.image}
                                alt={product.name}
                                className="max-h-[360px] w-auto object-contain"
                            />

                            <div className="absolute top-5 left-5 flex flex-wrap gap-1.5">
                                {product.isOrganic && (
                                    <span className="bg-app-green flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-white">
                                        <LeafIcon className="h-3 w-3" />
                                        Orgânico
                                    </span>
                                )}
                                {product.discount > 0 && (
                                    <span className="bg-app-orange rounded-full px-2.5 py-1 text-xs font-semibold text-white">
                                        {product.discount}% OFF
                                    </span>
                                )}
                            </div>
                        </div>
                        {/* RIGHT SIDE - DETAILS */}
                        <div className="flex flex-col justify-center p-6 md:p-10">
                            <span className="text-app-text-light mb-2 text-xs font-medium tracking-wider">
                                {categoryName}
                            </span>

                            <h1 className="text-app-green mb-1 text-2xl font-semibold md:text-3xl">
                                {product.name}
                            </h1>
                            <p className="text-app-text-light mb-3 text-sm">
                                de{' '}
                                <Link
                                    to={`/lojas/${product.store.slug}`}
                                    className="text-app-green font-semibold hover:underline"
                                >
                                    {product.store.name}
                                </Link>
                                {storeRating && storeRating.count > 0 && (
                                    <span
                                        role="img"
                                        aria-label={`Nota da loja: ${formatRating(storeRating.average)} de 5, ${formatReviewCount(storeRating.count)}`}
                                        className="ml-2 inline-flex items-center gap-1 align-middle text-sm"
                                    >
                                        <StarIcon className="text-app-warning fill-app-warning size-3.5" />
                                        <span className="text-app-text font-medium">
                                            {formatRating(storeRating.average)}
                                        </span>
                                        ({storeRating.count})
                                    </span>
                                )}
                                {!storeOpen && (
                                    <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                                        Fechada agora
                                    </span>
                                )}
                            </p>

                            {/* RATING */}
                            {product.rating > 0 && (
                                <div className="mb-5 flex items-center gap-2">
                                    <StarRating value={product.rating} />

                                    <span className="text-sm font-medium">
                                        {formatRating(product.rating)}
                                    </span>

                                    <span className="text-app-text-light text-sm">
                                        {formatReviewCount(product.reviewCount)}
                                    </span>
                                </div>
                            )}
                            {/* PRICE */}
                            <div className="mb-5 flex flex-wrap items-baseline gap-x-3">
                                {shownPrice.startsAt && (
                                    <span className="text-app-text-light w-full text-sm">
                                        a partir de
                                    </span>
                                )}
                                <span className="text-app-green text-3xl font-semibold md:text-4xl">
                                    {formatPrice(shownPrice.price)}
                                </span>
                                {shownPrice.originalPrice !== null && (
                                    <span className="text-app-text-light text-lg line-through">
                                        {formatPrice(shownPrice.originalPrice)}
                                    </span>
                                )}
                                <span className="text-app-text-light text-sm">
                                    /{product.unit}
                                </span>
                            </div>
                            {/* DESCRIPTION */}
                            {product.description && (
                                <p className="text-app-text-light mb-6 text-sm leading-relaxed">
                                    {product.description}
                                </p>
                            )}

                            {/* AVAILABILITY */}
                            {!canOrder && (
                                <p className="text-app-error mb-6 text-sm font-medium">
                                    Indisponível no momento.
                                </p>
                            )}

                            {/* OPTIONS */}
                            {hasOptions && (
                                <ProductOptionsPicker
                                    groups={optionGroups}
                                    selected={optionIds}
                                    onChange={(ids) => {
                                        setOptionIds(ids)
                                        setChoiceProblem(null)
                                    }}
                                    problem={choiceProblem}
                                    disabled={!canOrder}
                                />
                            )}

                            {/* QUANTITY + ADD TO CART */}
                            <div className="flex items-center gap-3">
                                {/* QUANTITY */}
                                <div className="border-app-border flex items-center overflow-hidden rounded-xl border">
                                    <button
                                        type="button"
                                        aria-label="Diminuir quantidade"
                                        onClick={handleMinus}
                                        disabled={!canOrder}
                                        className="hover:bg-app-cream p-3 transition-colors disabled:opacity-40"
                                    >
                                        <MinusIcon className="h-4 w-4" />
                                    </button>

                                    <span
                                        aria-live="polite"
                                        className="min-w-12 px-5 text-center font-semibold"
                                    >
                                        {displayQuantity}
                                    </span>

                                    <button
                                        type="button"
                                        aria-label="Aumentar quantidade"
                                        onClick={handlePlus}
                                        disabled={
                                            !canOrder ||
                                            displayQuantity >= MAX_ITEM_QUANTITY
                                        }
                                        className="hover:bg-app-cream p-3 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                        <PlusIcon className="h-4 w-4" />
                                    </button>
                                </div>
                                {/* ADD TO CART */}
                                <button
                                    type="button"
                                    onClick={handleAdd}
                                    disabled={
                                        !canOrder || (!inCart && !storeOpen)
                                    }
                                    className={`flex-center flex-1 gap-2 rounded-xl px-3 py-3 font-semibold transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                                        inCart
                                            ? 'bg-app-cream text-app-green border-app-green border'
                                            : 'bg-app-orange hover:bg-app-orange-dark text-white'
                                    }`}
                                >
                                    <ShoppingCartIcon
                                        className={`size-4 shrink-0 ${hasOptions ? 'max-sm:hidden' : ''}`}
                                    />
                                    {inCart
                                        ? 'Adicionado ao carrinho'
                                        : storeOpen
                                          ? addLabel
                                          : 'Loja fechada agora'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
                {/* CUSTOMER REVIEWS */}
                <ProductReviewsSection
                    storeName={product.store.name}
                    reviews={shownReviews}
                    error={reviews.error}
                    loading={reviews.loading}
                    onRetry={reviews.reload}
                    onPageChange={setReviewsPage}
                />

                {/* RELATED PRODUCTS */}
                {relatedProducts.length > 0 && (
                    <section className="mt-12 mb-44">
                        <div className="mb-6 flex items-center justify-between">
                            <div>
                                <h2 className="text-app-green text-2xl font-semibold">
                                    Produtos relacionados
                                </h2>
                                <p className="text-app-text-light mt-1 text-sm">
                                    Mais produtos de {product.store.name}
                                </p>
                            </div>
                            <Link
                                className="text-app-orange hover:text-app-orange-dark flex items-center gap-1 text-sm font-semibold transition-colors"
                                to={`/lojas/${product.store.slug}`}
                            >
                                Ver mais <ArrowRightIcon className="size-4" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:gap-8">
                            {relatedProducts.map((rp) => (
                                <ProductCard
                                    key={rp.id}
                                    product={rp}
                                />
                            ))}
                        </div>
                    </section>
                )}
            </div>
        </div>
    )
}

export default ProductsPage

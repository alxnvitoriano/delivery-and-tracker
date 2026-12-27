import {
  ArrowUpRightIcon,
  BikeIcon,
  ChevronDownIcon,
  LogOutIcon,
  MapPinIcon,
  MenuIcon,
  PackageIcon,
  SearchIcon,
  ShieldIcon,
  ShoppingCartIcon,
  StoreIcon,
  UserIcon,
  UserRoundCogIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useCart } from "../context/useCart";
import { useAuth } from "../context/useAuth";

const Navbar = () => {
  const { user, logout } = useAuth();
  const { cartCount, setIsCartOpen } = useCart();

  const [searchQuery, setSearchQuery] = useState("");
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const navigate = useNavigate();

  const handleSearch = (e: React.SubmitEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchQuery("");
      // fecha o teclado no celular para os resultados ficarem visíveis
      e.currentTarget.querySelector("input")?.blur();
    }
  };

  // o mesmo formulário aparece na linha principal (sm+) e numa linha própria no celular
  const renderSearchForm = (className: string) => (
    <form role="search" onSubmit={handleSearch} className={className}>
      <div className="relative w-full">
        <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-zinc-500" />
        <input
          type="text"
          aria-label="Buscar produtos"
          enterKeyHint="search"
          placeholder="Busque por items"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-8 p-2 bg-orange-50 rounded-full ring ring-app-orange/15 focus:ring-app-orange/30"
        />
      </div>
    </form>
  );

  const handleLogout = async () => {
    setUserMenuOpen(false);
    await logout();
    toast.success("Você saiu da sua conta");
    navigate("/");
  };

  return (
    <nav className="bg-white sticky top-0 z-50 border-b border-app-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between h-16 gap-4">
        {/* LOGO */}
        <Link
          to="/"
          className="flex items-center gap-2 text-[22px] font-medium shrink-0"
        >
          <BikeIcon size={24} /> MucuriFood
        </Link>

        <div className="w-full flex items-center justify-end gap-4 lg:gap-10">
          {/* NavLinks - Desktop */}
          <div className="hidden md:flex items-center gap-6 text-sm text-zinc-600">
            <Link to="/">Home</Link>
            <Link to="/lojas">Lojas</Link>
            <Link to="/products">Produtos</Link>
            <Link to="/deals" className="text-app-orange">
              Promoções
            </Link>
          </div>
          {/* SEARCH - Desktop */}
          {renderSearchForm("hidden sm:flex flex-1 max-w-sm text-xs sm:text-sm")}
          {/* RIGHT ACTIONS */}
          <div className="flex items-center gap-3">
            {/* CART */}

            <button
              aria-label="abrir carrinho"
              className="relative p-2 rounded-xl"
              onClick={() => setIsCartOpen(true)}
            >
              <ShoppingCartIcon className="size-5 text-zinc-900" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-1 size-4 bg-app-orange text-white text-[10px] rounded-full flex-center">
                  {cartCount}
                </span>
              )}
            </button>

            {/* USER */}

            <div className="relative">
              {user ? (
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2 p-2"
                >
                  <div className="size-7 rounded-full bg-green-950 text-white flex-center">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <ChevronDownIcon className="size-3 text-zinc-500" />
                </button>
              ) : (
                <div className="flex-center gap-2">
                  <Link
                    to="/login"
                    className="hidden md:flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-green-950 rounded-full hover:bg-green-950-light transition-colors"
                  >
                    <UserIcon size={16} className="" /> Entrar
                  </Link>
                  {userMenuOpen ? (
                    <XIcon
                      className="md:hidden"
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                    />
                  ) : (
                    <MenuIcon
                      className="md:hidden"
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                    />
                  )}
                </div>
              )}
              {userMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setUserMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2.5 w-56 bg-white rounded-xl shadow-lg border border-app-border py-2 z-50 animate-fade-in">
                    {user && (
                      <div className="px-4 py-2 border-b border-app-border">
                        <p className="text-sm font-medium text-zinc-900">
                          {user?.name}
                        </p>
                        <p className="text-xs text-zinc-500">{user?.email}</p>
                      </div>
                    )}
                    <div onClick={() => setUserMenuOpen(false)}>
                      {!user && (
                        <Link to="/login" className="dropdown-link">
                          <UserIcon size={16} />
                          Entrar
                        </Link>
                      )}
                      {!user && (
                        <Link to="/cadastrar-loja" className="dropdown-link">
                          <StoreIcon size={16} />
                          Tenha sua loja no MucuriFood
                        </Link>
                      )}
                      {!user && (
                        <Link
                          to="/cadastrar-entregador"
                          className="dropdown-link"
                        >
                          <BikeIcon size={16} />
                          Seja entregador
                        </Link>
                      )}
                      {user && (
                        <Link to="/account" className="dropdown-link">
                          <UserRoundCogIcon size={16} />
                          Minha conta
                        </Link>
                      )}
                      {user?.role === "CLIENTE" && (
                        <Link to="/orders" className="dropdown-link">
                          <PackageIcon size={16} />
                          Meus pedidos
                        </Link>
                      )}
                      {user?.role === "CLIENTE" && (
                        <Link to="/addresses" className="dropdown-link">
                          <MapPinIcon size={16} />
                          Endereços
                        </Link>
                      )}
                      <Link to="/lojas" className="dropdown-link md:hidden">
                        <ArrowUpRightIcon size={16} />
                        Lojas
                      </Link>
                      <Link to="/products" className="dropdown-link md:hidden">
                        <ArrowUpRightIcon size={16} />
                        Produtos
                      </Link>

                      <Link to="/deals" className="dropdown-link md:hidden">
                        <ArrowUpRightIcon size={16} />
                        Promoções
                      </Link>
                      {user?.role === "ENTREGADOR" && (
                        <Link to="/delivery" className="dropdown-link">
                          <BikeIcon size={16} />
                          Minhas entregas
                        </Link>
                      )}
                      {user?.role === "LOJISTA" && (
                        <Link to="/painel" className="dropdown-link">
                          <StoreIcon
                            size={16}
                            className="text-app-orange-dark"
                          />
                          <span className="text-app-orange-dark">
                            Painel da loja
                          </span>
                        </Link>
                      )}
                      {user?.role === "ADMIN" && (
                        <Link to="/admin" className="dropdown-link">
                          <ShieldIcon
                            size={16}
                            className="text-app-orange-dark"
                          />
                          <span className="text-app-orange-dark">
                            Painel Admin
                          </span>
                        </Link>
                      )}
                      {user && (
                        <div className="border-t border-app-border pt-1">
                          <button
                            onClick={handleLogout}
                            className="flex items-center gap-3 px-4 py-2.5 text-sm text-app-erro hover:bg-red-50 w-full transition-colors"
                          >
                            <LogOutIcon size={16} /> Sair
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* SEARCH - Mobile (text-base: abaixo de 16px o iOS dá zoom ao focar) */}
      <div className="sm:hidden px-4 pb-3">
        {renderSearchForm("flex text-base")}
      </div>
    </nav>
  );
};

export default Navbar;

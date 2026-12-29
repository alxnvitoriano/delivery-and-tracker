import { Suspense } from "react";
import { Toaster } from "react-hot-toast";
import { Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import AppLayout from "./pages/AppLayout";
import Loading from "./components/Loading";
import ErrorBoundary from "./components/ErrorBoundary";
import ProtectedRoute from "./components/ProtectedRoute";
import { lazyPage } from "./utils/lazyPage";

// Só a Home e o layout da loja vão no pacote inicial. O resto baixa ao abrir
// a página: quem compra não baixa o admin, e o mapa (Leaflet) só vem no
// acompanhamento do pedido. lazyPage recarrega o site se o arquivo da página não
// existir mais (versão nova no ar).
const NotFound = lazyPage(() => import("./pages/NotFound"));
const Login = lazyPage(() => import("./pages/Login"));
const ForgotPassword = lazyPage(() => import("./pages/ForgotPassword"));
const ResetPassword = lazyPage(() => import("./pages/ResetPassword"));
const StoreSignup = lazyPage(() => import("./pages/StoreSignup"));
const Products = lazyPage(() => import("./pages/Products"));
const ProductsPage = lazyPage(() => import("./pages/ProductsPage"));
const Stores = lazyPage(() => import("./pages/Stores"));
// Política de Privacidade e Termos de Uso: as duas páginas num arquivo só
const PrivacyPage = lazyPage(() =>
  import("./pages/Legal").then((m) => ({ default: m.PrivacyPage })),
);
const TermsPage = lazyPage(() =>
  import("./pages/Legal").then((m) => ({ default: m.TermsPage })),
);
const StorePage = lazyPage(() => import("./pages/StorePage"));
const SearchResults = lazyPage(() => import("./pages/SearchResults"));
const FlashDeals = lazyPage(() => import("./pages/FlashDeals"));
const Checkout = lazyPage(() => import("./pages/Checkout"));
const MyOrders = lazyPage(() => import("./pages/MyOrders"));
const OrdersTracking = lazyPage(() => import("./pages/OrdersTracking"));
const Addresses = lazyPage(() => import("./pages/Addresses"));
const Account = lazyPage(() => import("./pages/Account"));
const DeliveryLogin = lazyPage(() => import("./pages/delivery/DeliveryLogin"));
const PartnerSignup = lazyPage(() => import("./pages/delivery/PartnerSignup"));
const DeliveryLayout = lazyPage(() => import("./pages/delivery/DeliveryLayout"));
const DeliveryDashboard = lazyPage(
  () => import("./pages/delivery/DeliveryDashboard"),
);
const AdminLayout = lazyPage(() => import("./pages/admin/AdminLayout"));
const AdminDashboard = lazyPage(() => import("./pages/admin/AdminDashboard"));
const AdminProducts = lazyPage(() => import("./pages/admin/AdminProducts"));
const AdminProductForm = lazyPage(() => import("./pages/admin/AdminProductForm"));
const AdminOptions = lazyPage(() => import("./pages/admin/AdminOptions"));
const AdminOptionForm = lazyPage(() => import("./pages/admin/AdminOptionForm"));
const AdminOrders = lazyPage(() => import("./pages/admin/AdminOrders"));
const AdminReviews = lazyPage(() => import("./pages/admin/AdminReviews"));
const AdminStore = lazyPage(() => import("./pages/admin/AdminStore"));
const AdminStores = lazyPage(() => import("./pages/admin/AdminStores"));
const AdminFees = lazyPage(() => import("./pages/admin/AdminFees"));
const ConnectMercadoPago = lazyPage(
  () => import("./pages/admin/ConnectMercadoPago"),
);
const AdminDeliveryPartners = lazyPage(
  () => import("./pages/admin/AdminDeliveryPartners"),
);

// as telas de uma loja, iguais em /admin e em /painel
const storePanelRoutes = (
  <>
    <Route index element={<AdminDashboard />} />
    <Route path="products" element={<AdminProducts />} />
    <Route path="products/new" element={<AdminProductForm />} />
    <Route path="products/:id/edit" element={<AdminProductForm />} />
    <Route path="options" element={<AdminOptions />} />
    <Route path="options/new" element={<AdminOptionForm />} />
    <Route path="options/:id/edit" element={<AdminOptionForm />} />
    <Route path="orders" element={<AdminOrders />} />
    <Route path="reviews" element={<AdminReviews />} />
    <Route path="delivery-partners" element={<AdminDeliveryPartners />} />
    <Route path="store" element={<AdminStore />} />
  </>
);

const App = () => {
  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            background: "#1B3022",
            color: "#fff",
            borderRadius: "12px",
            fontSize: "14px",
          },
        }}
      />
      {/* páginas sem layout; as dos layouts carregam dentro deles, sem
          esconder o menu */}
      <ErrorBoundary>
        <Suspense fallback={<Loading />}>
          <Routes>
            {/* Auth Pages - No Navbar and Footer */}
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/cadastrar-loja" element={<StoreSignup />} />
            <Route path="/cadastrar-entregador" element={<PartnerSignup />} />
            {/* Main Pages - Navbar and Footer */}
            <Route path="/" element={<AppLayout />}>
              <Route index element={<Home />} />
              <Route path="/products" element={<Products />} />
              <Route path="/products/:id" element={<ProductsPage />} />
              <Route path="/lojas" element={<Stores />} />
              <Route path="/privacidade" element={<PrivacyPage />} />
              <Route path="/termos" element={<TermsPage />} />
              <Route path="/lojas/:slug" element={<StorePage />} />
              <Route path="/search" element={<SearchResults />} />
              <Route path="/deals" element={<FlashDeals />} />
              {/* pedidos e endereços são só do cliente (a API recusa os outros papéis) */}
              <Route element={<ProtectedRoute roles={["CLIENTE"]} />}>
                <Route path="/checkout" element={<Checkout />} />
                <Route path="/orders" element={<MyOrders />} />
                <Route path="/orders/:id" element={<OrdersTracking />} />
                <Route path="/addresses" element={<Addresses />} />
              </Route>
              {/* minha conta: qualquer papel logado */}
              <Route element={<ProtectedRoute />}>
                <Route path="/account" element={<Account />} />
              </Route>
              {/* qualquer endereço que não existe, inclusive dentro de /admin,
                  /painel e /delivery */}
              <Route path="*" element={<NotFound />} />
            </Route>
            {/* Painel das lojas - own layout (Navbar + sidebar, no Footer).
                ADMIN: /admin, escolhendo a loja; LOJISTA: /painel, só a dele */}
            <Route element={<ProtectedRoute roles={["ADMIN"]} />}>
              <Route path="/admin" element={<AdminLayout />}>
                {storePanelRoutes}
                <Route path="stores" element={<AdminStores />} />
                <Route path="fees" element={<AdminFees />} />
              </Route>
            </Route>
            <Route element={<ProtectedRoute roles={["LOJISTA"]} />}>
              <Route path="/painel" element={<AdminLayout />}>
                {storePanelRoutes}
              </Route>
            </Route>
            {/* volta do Mercado Pago depois de a loja autorizar a conta dela; o endereço
                está cadastrado na aplicação do Mercado Pago (DEPLOY.md, 2.1) */}
            <Route element={<ProtectedRoute roles={["ADMIN", "LOJISTA"]} />}>
              <Route
                path="/conectar-mercado-pago"
                element={<ConnectMercadoPago />}
              />
            </Route>
            {/* Delivery Partner Pages - own layout, no Navbar and Footer */}
            <Route path="/delivery/login" element={<DeliveryLogin />} />
            <Route
              element={
                <ProtectedRoute roles={["ENTREGADOR"]} loginPath="/delivery/login" />
              }
            >
              <Route path="/delivery" element={<DeliveryLayout />}>
                <Route index element={<DeliveryDashboard />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
};

export default App;

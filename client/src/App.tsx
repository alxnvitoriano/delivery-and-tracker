import { lazy, Suspense } from "react";
import { Toaster } from "react-hot-toast";
import { Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import AppLayout from "./pages/AppLayout";
import Loading from "./components/Loading";
import ProtectedRoute from "./components/ProtectedRoute";

// Só a Home e o layout da loja vão no pacote inicial. O resto baixa ao abrir
// a página: quem compra não baixa o admin, e o mapa (Leaflet) só vem no
// acompanhamento do pedido.
const Login = lazy(() => import("./pages/Login"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const StoreSignup = lazy(() => import("./pages/StoreSignup"));
const Products = lazy(() => import("./pages/Products"));
const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const Stores = lazy(() => import("./pages/Stores"));
// Política de Privacidade e Termos de Uso: as duas páginas num arquivo só
const PrivacyPage = lazy(() =>
  import("./pages/Legal").then((m) => ({ default: m.PrivacyPage })),
);
const TermsPage = lazy(() =>
  import("./pages/Legal").then((m) => ({ default: m.TermsPage })),
);
const StorePage = lazy(() => import("./pages/StorePage"));
const SearchResults = lazy(() => import("./pages/SearchResults"));
const FlashDeals = lazy(() => import("./pages/FlashDeals"));
const Checkout = lazy(() => import("./pages/Checkout"));
const MyOrders = lazy(() => import("./pages/MyOrders"));
const OrdersTracking = lazy(() => import("./pages/OrdersTracking"));
const Addresses = lazy(() => import("./pages/Addresses"));
const Account = lazy(() => import("./pages/Account"));
const DeliveryLogin = lazy(() => import("./pages/delivery/DeliveryLogin"));
const PartnerSignup = lazy(() => import("./pages/delivery/PartnerSignup"));
const DeliveryLayout = lazy(() => import("./pages/delivery/DeliveryLayout"));
const DeliveryDashboard = lazy(
  () => import("./pages/delivery/DeliveryDashboard"),
);
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminProducts = lazy(() => import("./pages/admin/AdminProducts"));
const AdminProductForm = lazy(() => import("./pages/admin/AdminProductForm"));
const AdminOptions = lazy(() => import("./pages/admin/AdminOptions"));
const AdminOptionForm = lazy(() => import("./pages/admin/AdminOptionForm"));
const AdminOrders = lazy(() => import("./pages/admin/AdminOrders"));
const AdminReviews = lazy(() => import("./pages/admin/AdminReviews"));
const AdminStore = lazy(() => import("./pages/admin/AdminStore"));
const AdminStores = lazy(() => import("./pages/admin/AdminStores"));
const AdminFees = lazy(() => import("./pages/admin/AdminFees"));
const AdminDeliveryPartners = lazy(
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
    </>
  );
};

export default App;

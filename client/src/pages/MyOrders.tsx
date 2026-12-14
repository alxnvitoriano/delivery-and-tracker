import { useEffect, useState } from "react";
import type { Order } from "../types";
import { Link, useSearchParams } from "react-router-dom";
import { useCart } from "../context/useCart";
import { dummyDashboardOrdersData, statusColors } from "../assets/assets";
import Loading from "../components/Loading";
import { CalendarIcon, ChevronRightIcon, PackageIcon } from "lucide-react";

// pedidos de exemplo enquanto não há API de pedidos
const sampleOrders = dummyDashboardOrdersData as unknown as Order[];

const MyOrders = () => {
  const currency = import.meta.env.VITE_CURRENCY_SYMBOL || "R$";

  const orders = sampleOrders;
  const [searchParams, setSearchParams] = useSearchParams();
  const cameFromCheckout = Boolean(searchParams.get("clearCart"));
  // ao voltar do checkout, simula o tempo de registrar o pedido
  const [loading, setLoading] = useState(cameFromCheckout);
  const [activeTab, setActiveTab] = useState("all");

  const tabs = ["Todos", "Pronto", "Saiu para entrega", "Entregue"];

  const { clearCart } = useCart();

  // voltando do checkout: esvazia o carrinho e limpa a URL
  useEffect(() => {
    if (!cameFromCheckout) return;
    clearCart();
    setSearchParams({});
  }, [cameFromCheckout, clearCart, setSearchParams]);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setLoading(false), 2000);
    return () => clearTimeout(timer);
  }, [loading]);

  return (
    <div className="min-h-screen bg-app-cream mb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-2xl font-semibold text-app-green mb-6">
          Meus pedidos
          {/* TABS */}
          <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
            {tabs.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 text-sm font-medium rounded-xl
              whitespace-nowrap transition-colors ${
                activeTab === tab
                  ? "bg-app-green text-white"
                  : "bg-white text-app-text-light hover:bg-app-cream"
              }`}
              >
                {tab === "Todos" ? "Todos pedidos" : tab}
              </button>
            ))}
          </div>
          {/* ORDERS LIST */}
          {loading ? (
            <Loading />
          ) : orders.length === 0 ? (
            <div className="text-center py-16">
              <PackageIcon className="size-16 text-app-border mx-auto mb-4" />
              <h2 className="text-lg font-medium text-app-green mb-2">
                Nenhum pedido feito.
              </h2>
              <p className="text-sm text-app-text-light mb-4">
                Faça um pedido para vê-los aqui.
              </p>
              <Link
                className="inline-flex px-4 py-2 bg-app-green text-white text-sm rounded-lg"
                to="/products"
              >
                Fazer pedido
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => (
                <Link
                  key={order._id}
                  to={`/orders/${order._id}`}
                  className="block max-w-4xl bg-white rounded-2xl p-5 hover:shadow transition-all"
                >
                  {/* ORDERS ID, DATE & STATUS */}
                  <div className="flex items-start justify-between mb-3">
                    {/* left */}
                    <div className="">
                      <div className="cc">
                        <p className="text-sm font-medium text-app-green">
                          Pedido #{order._id.slice(-8).toUpperCase()}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <CalendarIcon className="size-3 text-app-text-light" />
                          <span className="text-xs text-app-text-light">
                            {new Date(order.createdAt).toLocaleDateString(
                              "pt-BR",
                              {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              },
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* right */}
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-4 py-1 text-xs font-medium rounded-full ${statusColors[order.status] || "bg-gray-100 text-gray-700"}`}
                      >
                        {order.status}
                      </span>
                      <ChevronRightIcon className="size-4 text-app-text-light" />
                    </div>
                  </div>
                  {/* ITEMS THUMBNAILS */}
                  <div className="flex items-center gap-2 mb-3">
                    {order.items.slice(0, 4).map((item, i) => (
                      <img
                        key={i}
                        src={item.image}
                        alt={item.name}
                        className="size-12 sm:size-16 rounded-lg object-cover border border-app-border"
                      />
                    ))}
                    {order.items.length > 4 && (
                      <div className="size-12 sm:size-16 rounded-lg bg-app-cream flex-center text-xs font-semibold text-app-text-light">
                        +{order.items.length - 4}
                      </div>
                    )}
                  </div>

                  {/* TOTAL ITEMS & PRICE */}
                  <div className="flex justify-between items-center pt-3 text-sm">
                    <span className="text-app-text-light">
                      {order.items.length} itens
                    </span>
                    <span className="font-semibold text-app-green">
                      {currency} {order.total.toFixed(2)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </h1>
      </div>
    </div>
  );
};

export default MyOrders;

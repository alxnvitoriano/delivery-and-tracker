import { Suspense } from "react";
import { Outlet } from "react-router-dom";
import Banner from "../components/Banner";
import Loading from "../components/Loading";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import CartSidebar from "../components/CartSidebar";
import CartStoreSwitchModal from "../components/CartStoreSwitchModal";

const AppLayout = () => {
  return (
    <>
      <Banner />
      <Navbar />
      <main className="min-h-screen">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      <CartSidebar />
      <CartStoreSwitchModal />
    </>
  );
};

export default AppLayout;

import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { UserRole } from "../types";
import { homePathFor, useAuth } from "../context/useAuth";
import Loading from "./Loading";

interface ProtectedRouteProps {
  // papéis aceitos; sem a lista, basta estar logado
  roles?: UserRole[];
  // tela de login para quem não está logado
  loginPath?: string;
}

const ProtectedRoute = ({ roles, loginPath = "/login" }: ProtectedRouteProps) => {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === "loading") return <Loading />;

  // guarda a página pedida para voltar a ela depois do login
  if (!user) return <Navigate to={loginPath} replace state={{ from: location }} />;

  // logado com outro papel: vai para a própria área
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={homePathFor(user.role)} replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;

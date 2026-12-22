import { useState } from "react";
import { heroSectionData } from "../assets/assets";
import { Link, Navigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import {
  BikeIcon,
  Loader2Icon,
  LockIcon,
  MailIcon,
  UserIcon,
} from "lucide-react";
import { homePathFor, useAuth } from "../context/useAuth";
import { errorMessage } from "../services/api";
import Loading from "../components/Loading";
import TermsCheckbox, {
  TERMS_REQUIRED_MESSAGE,
} from "../components/TermsCheckbox";

// página que o ProtectedRoute guardou ao mandar o visitante para o login
type LoginState = { from?: { pathname: string; search: string } } | null;

const Login = () => {
  const { user, status, login, register } = useAuth();
  const location = useLocation();
  const [isLoginState, setIsLoginState] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [loading, setLoading] = useState(false);

  if (status === "loading") return <Loading />;

  // logado (ou acabou de entrar): volta à página pedida ou vai para a própria área
  if (user) {
    const from = (location.state as LoginState)?.from;
    const target = from ? from.pathname + from.search : homePathFor(user.role);
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    // o navegador já cobra a caixa (required); aqui, por garantia
    if (!isLoginState && !acceptTerms) {
      toast.error(TERMS_REQUIRED_MESSAGE);
      return;
    }
    setLoading(true);
    try {
      const loggedUser = isLoginState
        ? await login(email, password)
        : await register({ name, email, password, acceptTerms });
      toast.success(`Bem-vindo, ${loggedUser.name}!`);
    } catch (error) {
      toast.error(errorMessage(error));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Side */}

      <div className="hidden lg:flex lg:w-1/2 bg-app-green relative items-center justify-center">
        <img
          src={heroSectionData.hero_image}
          alt=""
          className="absolute inset-0 object-cover h-full bg-center opacity-10"
        />
        <div className="relative text-center px-12">
          <h2 className="text-4xl font-semibold text-white mb-4">
            Bem vindo de volta ao MucuriFoods!
          </h2>
          <p className="text-white/60 font-serif text-xl max-w-sm mx-auto">
            Espaço de lanchonetes, que entrega até a sua casa.
          </p>
        </div>
      </div>

      {/* Right Side */}
      <div className="flex-1 flex-center px-4 py-12 bg-app-cream">
        <div className="w-full max-w-md">
          {/* form header message */}
          <div className="text-center mb-8">
            <Link to="./" className="inline-flex items-center gap-2 mb-6">
              <BikeIcon className="size-8 text-app-green" />
              <span className="text-2xl font-semibold text-app-green">
                MucuriFoods
              </span>
            </Link>
            <h1 className="text-2xl font-semibold text-app-green mb-2">
              {isLoginState ? "Entre na sua conta" : "Crie a sua conta"}
            </h1>
            <p className="text-sm text-app-text-light">
              {isLoginState ? "Não tem conta?" : "Já possui conta?"}
              <button
                onClick={() => setIsLoginState(!isLoginState)}
                className="text-orange-500 ml-1 font-semibold hover:text-orange-600 transition-colors"
              >
                {isLoginState ? "Criar conta" : "Fazer Login"}
              </button>
            </p>
          </div>
          {/* login / register form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {!isLoginState && (
              <label className="text-sm flex flex-col gap-1">
                Nome
                <div className="relative">
                  <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-app-text-light" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    autoComplete="name"
                    placeholder="Seu nome"
                    className="w-full pl-11 pr-4 py-3 text-sm bg-white rounded-xl border not-focus:border-app-border-transition-all"
                  />
                </div>
              </label>
            )}
            <label className="text-sm flex flex-col gap-1">
              Email
              <div className="relative">
                <MailIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-app-text-light" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  placeholder="seunome@exemplo.com"
                  className="w-full pl-11 pr-4 py-3 text-sm bg-white rounded-xl border not-focus:border-app-border-transition-all"
                />
              </div>
            </label>
            <label className="text-sm flex flex-col gap-1">
              Senha
              <div className="relative">
                <LockIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-app-text-light" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={isLoginState ? undefined : 8}
                  autoComplete={isLoginState ? "current-password" : "new-password"}
                  placeholder="********"
                  className="w-full pl-11 pr-4 py-3 text-sm bg-white rounded-xl border not-focus:border-app-border-transition-all"
                />
              </div>
              {!isLoginState && (
                <span className="text-xs text-app-text-light">
                  Mínimo de 8 caracteres, com letras e números
                </span>
              )}
            </label>
            {isLoginState && (
              <div className="-mt-3 text-right">
                <Link
                  to="/forgot-password"
                  className="text-xs text-orange-500 font-medium hover:text-orange-600 transition-colors"
                >
                  Esqueceu a senha?
                </Link>
              </div>
            )}
            {!isLoginState && (
              <TermsCheckbox checked={acceptTerms} onChange={setAcceptTerms} />
            )}
            <button
              type="submit"
              disabled={loading}
              className="flex-center w-full py-3 bg-green-950 text-white font-semibold rounded-xl hover:bg-green-900 transition-colors disabled:opacity-50"
            >
              {loading ? (
                <Loader2Icon className="animate-spin" />
              ) : isLoginState ? (
                "Entrar"
              ) : (
                "Registrar-se"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Login;

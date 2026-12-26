import { ArrowRightIcon, BikeIcon } from "lucide-react";
import { heroSectionData } from "../../assets/assets";
import { Link } from "react-router-dom";

const Hero = () => {
  return (
    <section className="bg-app-green overflow-hidden min-h-[540px] mb-10 rounded-3xl flex items-center">
      <div className="grid items-center gap-8 px-5 sm:px-8 pt-8 sm:pt-12 pb-8 lg:py-10 w-full lg:grid-cols-2">
        <div className="max-w-xl xl:pl-10">
          <span className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-orange-300 bg-orange-300/10 rounded-full mb-5">
            <BikeIcon className="size-3.5" /> Restaurantes, lanchonetes e
            açaiterias
          </span>

          <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl text-white leading-tight text-balance mb-5">
            O sabor de Mucuri{" "}
            <span className="text-orange-300">na porta da sua casa</span>
          </h1>
          <p className="text-base text-white/70 leading-relaxed mb-8 max-w-md">
            {heroSectionData.description}
          </p>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/lojas"
              className="px-5 sm:px-7 py-3 bg-orange-400 text-white font-semibold rounded-full hover:bg-orange-500 transition-all flex-center gap-2 active:scale-[0.98]"
            >
              Pedir agora <ArrowRightIcon className="size-4" />
            </Link>

            <Link
              to="/products"
              className="px-5 sm:px-7 py-3 bg-white/10 text-white font-semibold rounded-full hover:bg-white/20 transition-all border border-white/20"
            >
              Ver produtos
            </Link>
          </div>
        </div>

        <img
          src={heroSectionData.hero_image}
          alt="Hambúrguer, tigela de açaí e prato feito, com a entrega de moto a caminho da casa do cliente"
          width={700}
          height={580}
          fetchPriority="high"
          className="mx-auto h-auto w-full max-w-md lg:max-w-none"
        />
      </div>
    </section>
  );
};

export default Hero;

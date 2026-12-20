import { lazy, Suspense, useEffect, useState } from "react";
import { useRoute, go } from "./lib/router";
import { useStore } from "./lib/store";
import { loadDemo } from "./lib/demo";
import { t, useLang } from "./i18n";
import { Icon, Logo, type IconName } from "./components/Icons";
import { ListSkeleton, Toasts } from "./components/kit";
import { Inicio } from "./views/Inicio";
import { Escanear } from "./views/Escanear";
import { Resultado } from "./views/Resultado";

const Historial = lazy(() => import("./views/Historial"));
const Despensa = lazy(() => import("./views/Despensa"));
const Cesta = lazy(() => import("./views/Cesta"));
const Comparar = lazy(() => import("./views/Comparar"));
const Familia = lazy(() => import("./views/Familia"));
const Explorar = lazy(() => import("./views/Explorar"));
const Alertas = lazy(() => import("./views/Alertas"));
const Tarjeta = lazy(() => import("./views/Tarjeta"));
const Cuidador = lazy(() => import("./views/Cuidador"));
const Receta = lazy(() => import("./views/Receta"));
const Ajustes = lazy(() => import("./views/Ajustes"));
const Onboarding = lazy(() => import("./views/Onboarding"));
const Benchmark = lazy(() => import("./views/Benchmark"));

const TABS: { id: string; icon: IconName; label: () => string }[] = [
  { id: "inicio", icon: "home", label: () => t("nav.inicio") },
  { id: "explorar", icon: "explore", label: () => t("nav.explorar") },
  { id: "escanear", icon: "scan", label: () => t("nav.escanear") },
  { id: "cesta", icon: "basket", label: () => t("nav.cesta") },
  { id: "familia", icon: "family", label: () => t("nav.familia") },
];
/** Screens that are full-bleed (no tab bar). */
const BARE = new Set(["resultado", "onboarding", "cuidador", "tarjeta"]);

export default function App() {
  useLang();
  const route = useRoute();
  const settings = useStore((s) => s.settings);
  const demo = useStore((s) => s.demo);
  const basketCount = useStore((s) => s.basket.length);
  const members = useStore((s) => s.members.length);
  const [booting, setBooting] = useState(() => new URLSearchParams(location.search).get("demo") === "1" && !demo);
  const [splash, setSplash] = useState(() => !sessionStorage.getItem("ojo.splash"));

  useEffect(() => {
    if (!booting) return;
    loadDemo().catch(() => undefined).finally(() => setBooting(false));
  }, [booting]);
  useEffect(() => {
    if (!splash) return;
    sessionStorage.setItem("ojo.splash", "1");
    const id = setTimeout(() => setSplash(false), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900);
    return () => clearTimeout(id);
  }, [splash]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0D0610" : "#24122B");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings.theme]);
  useEffect(() => { document.documentElement.classList.toggle("lupa", settings.lupa); }, [settings.lupa]);
  useEffect(() => { document.documentElement.classList.toggle("reduce-motion", settings.reduceMotion); }, [settings.reduceMotion]);
  useEffect(() => { window.scrollTo(0, 0); }, [route.path]);

  if (splash || booting) return <Splash />;
  // First run: show the welcome, except for links meant for someone else (caregiver profile) or the benchmark.
  const firstRun = !settings.onboarded && !demo && members === 0 && !["onboarding", "cuidador", "benchmark"].includes(route.name);
  const name = firstRun ? "onboarding" : route.name;
  const bare = BARE.has(name);

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-bg md:border-x-2 md:border-line">
      {!bare && <SafetyBar />}
      {!bare && <OfflineNote />}
      <main key={name} className={`page-in ${bare ? "" : "px-4 pb-36"}`}>
        <Suspense fallback={<div className="pt-10"><ListSkeleton /></div>}>
          {name === "inicio" && <Inicio />}
          {name === "escanear" && <Escanear />}
          {name === "resultado" && <Resultado id={route.params[0]} reveal={route.query.get("reveal") === "1"} />}
          {name === "historial" && <Historial />}
          {name === "despensa" && <Despensa />}
          {name === "cesta" && <Cesta />}
          {name === "comparar" && <Comparar a={route.params[0]} b={route.params[1]} />}
          {name === "familia" && <Familia edit={route.params[0]} />}
          {name === "explorar" && <Explorar />}
          {name === "alertas" && <Alertas />}
          {name === "tarjeta" && <Tarjeta id={route.params[0]} />}
          {name === "cuidador" && <Cuidador data={route.params[0]} />}
          {name === "receta" && <Receta />}
          {name === "ajustes" && <Ajustes />}
          {name === "onboarding" && <Onboarding />}
          {name === "benchmark" && <Benchmark />}
          {!KNOWN.has(name) && <Inicio />}
        </Suspense>
      </main>
      {!bare && <TabBar active={name} basket={basketCount} />}
      <Toasts />
    </div>
  );
}
const KNOWN = new Set(["inicio", "escanear", "resultado", "historial", "despensa", "cesta", "comparar", "familia", "explorar",
  "alertas", "tarjeta", "cuidador", "receta", "ajustes", "onboarding", "benchmark"]);

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

/** Offline: say what still works, and that scanning needs a connection. */
function OfflineNote() {
  const online = useOnline();
  if (online) return null;
  return (
    <p role="status" className="no-print flex items-center gap-2 bg-azafran px-4 py-1.5 text-[13px] font-semibold leading-snug text-tinta">
      <Icon name="info" size={16} className="shrink-0" />{t("offline.nota")}
    </p>
  );
}

/** Persistent, non-dismissible reminder (safety rule). */
export function SafetyBar({ overlay = false, fg = "text-white" }: { overlay?: boolean; fg?: string }) {
  return (
    <div role="note" className={`no-print sticky top-0 z-40 flex items-center gap-2 px-4 py-2 text-[13px] font-semibold leading-snug ${
      overlay ? `bg-black/15 ${fg}` : "bg-chrome text-white"}`}>
      <Icon name="shield" size={16} className={`shrink-0 ${overlay ? "" : "text-azafran"}`} />
      {t("seguridad.banner")}
    </div>
  );
}

function TabBar({ active, basket }: { active: string; basket: number }) {
  return (
    <nav aria-label={t("nav.principal")} className="no-print fixed inset-x-0 bottom-0 z-40 mx-auto max-w-xl px-3 pb-[max(env(safe-area-inset-bottom),12px)]">
      <div className="grid h-[72px] grid-cols-5 items-center rounded-[28px] bg-chrome text-[#CBBFD0] shadow-[0_10px_30px_rgba(36,18,43,.35)]">
        {TABS.map((tab) => {
          const on = active === tab.id || (tab.id === "inicio" && ["historial", "despensa", "alertas", "comparar", "receta", "ajustes", "benchmark"].includes(active));
          if (tab.id === "escanear") {
            return (
              <button key={tab.id} onClick={() => go("escanear")} aria-label={tab.label()} aria-current={on ? "page" : undefined}
                className="press mx-auto -mt-8 grid h-[70px] w-[70px] place-items-center rounded-[24px] border-[5px] border-bg bg-tomate text-white shadow-[0_6px_0_-1px_rgba(36,18,43,.35)]">
                <Icon name="scan" size={32} strokeWidth={2.2} />
              </button>
            );
          }
          return (
            <button key={tab.id} onClick={() => go(tab.id)} aria-current={on ? "page" : undefined}
              className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[11.5px] ${on ? "font-bold text-white" : ""}`}>
              <Icon name={tab.icon} size={24} strokeWidth={on ? 2.3 : 1.8} />
              {tab.label()}
              {tab.id === "cesta" && basket > 0 && (
                <span aria-label={t("cesta.n_productos", { n: basket })} className="absolute right-[18%] top-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-azafran px-1 text-[11px] font-bold text-tinta">{basket}</span>
              )}
              {on && <span aria-hidden className="absolute bottom-1.5 h-1 w-5 rounded-full bg-azafran" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-chrome text-white" role="status" aria-label={t("app.nombre")}>
      <div className="pop flex flex-col items-center">
        <Logo size={96} className="text-azafran" />
        <p className="display mt-3 text-6xl">{t("app.nombre")}</p>
        <p className="mt-2 text-white/75">{t("app.lema")}</p>
      </div>
    </div>
  );
}

import { useMemo } from "react";
import { go } from "../lib/router";
import { useStore, type ScanRecord, type State } from "../lib/store";
import { useAlerts, type AppAlert } from "../lib/alerts";
import { allergenLower } from "../lib/verdict";
import { fmtAgo, t, tn } from "../i18n";
import { AllergenIcon, Icon, Logo, type IconName } from "../components/Icons";
import { Avatar, Empty, IconButton, LinkButton, ProductThumb, SectionTitle, VerdictPill } from "../components/kit";
import { ArtHistory } from "../components/Art";

function greeting(now = new Date()) {
  const h = now.getHours();
  return h >= 6 && h < 13 ? t("inicio.buenos_dias") : h >= 13 && h < 21 ? t("inicio.buenas_tardes") : t("inicio.buenas_noches");
}

/** "Esta semana: 12 productos escaneados, 3 con leche." from the last 7 days of history. */
export function weekInsight(s: State, now = Date.now()) {
  const week = s.history.filter((h) => now - h.at < 7 * 86400_000);
  const contains = week.filter((h) => h.result.verdict?.overall === "CONTAINS").length;
  const byAllergen = new Map<string, number>();
  for (const h of week) {
    const found = new Set(h.result.verdict?.members.flatMap((m) => m.contains) ?? []);
    found.forEach((a) => byAllergen.set(a, (byAllergen.get(a) ?? 0) + 1));
  }
  const top = [...byAllergen.entries()].sort((a, b) => b[1] - a[1])[0];
  return { n: week.length, contains, top };
}

export function Inicio() {
  const s = useStore((x) => x);
  const { alerts } = useAlerts();
  const ins = useMemo(() => weekInsight(s), [s]);
  const recent = s.history.slice(0, 5);
  const visibleAlerts = alerts.filter((a) => !s.dismissedAlerts.includes(a.id));
  return (
    <div className="-mx-4">
      <header className="rounded-b-[34px] bg-chrome px-5 pb-6 pt-5 text-white">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-display text-[26px] font-extrabold tracking-tighter"><Logo size={34} className="text-azafran" />{t("app.nombre")}</span>
          <div className="flex gap-1">
            <span className="relative">
              <IconButton name="bell" label={t("alertas.titulo")} onClick={() => go("alertas")} className="text-white" />
              {visibleAlerts.length > 0 && <span aria-hidden className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-azafran ring-2 ring-chrome" />}
            </span>
            <IconButton name="settings" label={t("ajustes.titulo")} onClick={() => go("ajustes")} className="text-white" />
          </div>
        </div>
        <h1 className="display mt-5 text-[46px]">{s.settings.userName ? t("inicio.saludo", { saludo: greeting(), nombre: s.settings.userName }) : greeting()}</h1>
        <p className="mt-2 text-white/80">
          {ins.n === 0 ? t("inicio.semana_vacia")
            : ins.top ? t("inicio.semana_con", { productos: tn("inicio.productos", ins.n), k: ins.top[1], alergeno: allergenLower(ins.top[0]) })
            : t("inicio.semana", { productos: tn("inicio.productos", ins.n) })}
        </p>
        <div className="no-scrollbar -mx-5 mt-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1">
          {s.members.map((m) => (
            <button key={m.id} onClick={() => go(`familia/${m.id}`)} style={{ background: m.color }}
              className="press min-w-[46%] shrink-0 snap-start rounded-[22px] p-3 text-left text-white" aria-label={t("familia.editar_a", { nombre: m.name })}>
              <Avatar m={m} size={40} inverse />
              <span className="sr-only">{m.name}</span>
              <p aria-hidden className="mt-2 font-display text-xl font-extrabold tracking-tight" style={{ color: "#fff" }}>
                {m.name}{m.age ? ` · ${m.age}` : ""}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {m.allergens.length === 0 && <span className="text-sm text-white/85">{t("familia.sin_alergenos")}</span>}
                {m.allergens.slice(0, 4).map((a) => (
                  <span key={a} className="inline-flex items-center gap-1 rounded-full bg-black/20 py-0.5 pl-1 pr-2 text-xs font-semibold">
                    <AllergenIcon allergen={a} size={15} />{allergenLower(a)}</span>
                ))}
                {m.allergens.length > 4 && <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs font-semibold">+{m.allergens.length - 4}</span>}
              </div>
            </button>
          ))}
          {s.members.length === 0 ? (
            <button onClick={() => go("familia/nuevo")} className="press flex w-full items-center gap-3 rounded-[22px] bg-azafran p-4 text-left text-tinta">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-tinta text-azafran"><Icon name="plus" size={26} /></span>
              <span className="font-display text-xl font-extrabold leading-tight tracking-tight">{t("escanear.anade_familia")}</span>
            </button>
          ) : (
            <button onClick={() => go("familia/nuevo")} className="grid min-w-[30%] shrink-0 snap-start place-items-center rounded-[22px] border-2 border-dashed border-white/40 p-3 text-white/90">
              <span className="flex flex-col items-center gap-1 text-sm font-semibold"><Icon name="plus" size={28} />{t("familia.anadir")}</span>
            </button>
          )}
        </div>
      </header>

      <div className="px-4">
        {visibleAlerts.slice(0, 2).map((a) => <AlertCard key={a.id} a={a} />)}

        <SectionTitle>{t("inicio.atajos")}</SectionTitle>
        <div className="grid grid-cols-3 gap-2.5">
          <Quick icon="scan" label={t("atajo.codigo")} onClick={() => go("escanear")} tone="bg-tomate text-white" />
          <Quick icon="camera" label={t("atajo.foto")} onClick={() => go("escanear?modo=foto")} tone="bg-azafran text-tinta" />
          <Quick icon="keyboard" label={t("atajo.texto")} onClick={() => go("escanear?modo=texto")} tone="bg-oliva text-white" />
          <Quick icon="basket" label={t("atajo.compra")} onClick={() => go("cesta")} />
          <Quick icon="chef" label={t("atajo.receta")} onClick={() => go("receta")} />
          <Quick icon="card" label={t("atajo.tarjeta")} onClick={() => go(s.members[0] ? `tarjeta/${s.members[0].id}` : "familia")} />
        </div>

        {ins.n > 0 && (
          <>
            <SectionTitle>{t("inicio.tu_semana")}</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <Stat n={ins.n} label={tn("inicio.escaneados", ins.n)} />
              <Stat n={ins.contains} label={tn("inicio.con_alergenos", ins.contains)} accent />
            </div>
          </>
        )}

        <SectionTitle action={s.history.length > 0 && <LinkButton onClick={() => go("historial")}>{t("comun.ver_todo")}</LinkButton>}>{t("inicio.ultimos")}</SectionTitle>
        {recent.length === 0 ? (
          <Empty art={<ArtHistory />} title={t("historial.vacio_titulo")} text={t("historial.vacio_texto")}
            action={<button onClick={() => go("escanear")} className="min-h-12 rounded-2xl bg-tomate px-6 font-display text-lg font-extrabold text-white">{t("atajo.codigo")}</button>} />
        ) : (
          <ul className="space-y-2">{recent.map((r) => <ScanRow key={r.id} r={r} />)}</ul>
        )}

        <div className="mt-6 grid grid-cols-3 gap-2.5">
          <Quick icon="pantry" label={t("despensa.titulo")} onClick={() => go("despensa")} />
          <Quick icon="history" label={t("historial.titulo")} onClick={() => go("historial")} />
          <Quick icon="compare" label={t("comparar.titulo")} onClick={() => go("comparar")} />
        </div>
      </div>
    </div>
  );
}

function Quick({ icon, label, onClick, tone = "card-hard press text-ink" }: { icon: IconName; label: string; onClick: () => void; tone?: string }) {
  return (
    <button onClick={onClick} className={`flex min-h-[88px] flex-col items-start justify-between rounded-[20px] p-3 text-left ${tone} ${tone.includes("card-hard") ? "" : "press border-[2.5px] border-tinta shadow-[3px_3px_0_#24122B]"}`}>
      <Icon name={icon} size={26} />
      <span className="font-display text-[15px] font-extrabold leading-tight tracking-tight">{label}</span>
    </button>
  );
}

function Stat({ n, label, accent }: { n: number; label: string; accent?: boolean }) {
  return (
    <div className={`card-hard p-3.5 ${accent ? "bg-tomate-tint dark:bg-surface" : ""}`}>
      <p className={`display text-[44px] ${accent ? "text-tomate" : ""}`}>{n}</p>
      <p className="mt-1 text-sm font-semibold leading-tight">{label}</p>
    </div>
  );
}

export function ScanRow({ r, onClick, right }: { r: ScanRecord; onClick?: () => void; right?: React.ReactNode }) {
  const p = r.result.product?.found ? r.result.product : null;
  const v = r.result.verdict!;
  const title = p?.product_name || (r.mode === "photo" ? t("historial.foto_etiqueta") : t("historial.texto_escrito"));
  return (
    <li>
      <button onClick={onClick ?? (() => go(`resultado/${r.id}`))}
        className="flex w-full items-center gap-3 rounded-[18px] border-2 border-line bg-surface p-2 pr-3 text-left">
        <ProductThumb src={p?.image_url} size={52} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-sm text-ink-soft">{[p?.brands?.split(",")[0], fmtAgo(r.at)].filter(Boolean).join(" · ")}</span>
        </span>
        {right ?? <VerdictPill v={v.overall} short />}
      </button>
    </li>
  );
}

export function AlertCard({ a }: { a: AppAlert }) {
  return (
    <button onClick={() => go(a.recordId ? `resultado/${a.recordId}` : "alertas")}
      className="press mt-5 flex w-full items-start gap-3 rounded-[20px] border-[2.5px] border-tinta bg-azafran p-3.5 text-left text-tinta shadow-[4px_4px_0_#24122B]">
      <Icon name={a.kind === "aesan" ? "alert" : "refresh"} size={26} className="mt-0.5 shrink-0" />
      <span>
        <span className="block font-display text-[17px] font-extrabold tracking-tight">{a.title}</span>
        <span className="block text-[15px] leading-snug">{a.body}</span>
        {a.snapshot && <span className="mt-1 block text-xs font-semibold">{t("alertas.es_copia")}</span>}
      </span>
    </button>
  );
}

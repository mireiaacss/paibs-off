import { useMemo, useState } from "react";
import { api } from "../lib/api";
import { go } from "../lib/router";
import { useStore, type Member } from "../lib/store";
import { allergenLower } from "../lib/verdict";
import { fmtList, fmtNum, t, useLang } from "../i18n";
import { AllergenIcon, Icon } from "../components/Icons";
import { Avatar, Btn, errorText, PageHeader } from "../components/kit";

interface Item {
  text: string; contains: string[]; may_contain: string[]; unclear: { span: string; possible: string[] }[];
  dishes: { dish: string; allergens: string[]; always: string[]; often: string[]; receta: string }[];
  typical: string[]; typical_always: string[]; typical_often: string[]; unknown: boolean;
}
type Mode = "menu" | "recipe";
type Level = "contains" | "ask" | "none";
interface Line { m: Member; level: Level; text: string }

/**
 * Per person: what the text says (contains), what to ask about (may contain, the dish's usual recipe,
 * unclear words, an unknown dish), or nothing found. Never "you can eat it".
 */
export function readItem(it: Item, m: Member, mode: Mode = "menu"): Line {
  const mine = (xs: string[] = []) => xs.filter((a) => m.allergens.includes(a));
  const list = (xs: string[]) => fmtList(xs.map(allergenLower));
  const c = mine(it.contains);
  if (c.length) return { m, level: "contains", text: t("receta.lleva", { que: list(c) }) };
  const may = mine(it.may_contain), always = mine(it.typical_always), often = mine(it.typical_often);
  const covered = new Set([...may, ...always, ...often]);
  const unc = it.unclear.filter((u) => mine(u.possible).some((a) => !covered.has(a)));
  const ex = m.custom_exclusions.filter((e) => it.text.toLocaleLowerCase().includes(e.toLocaleLowerCase()));
  const parts = [
    may.length ? t("receta.puede", { que: list(may) }) : "",
    always.length ? t("receta.normalmente", { que: list(always) }) : "",
    often.length ? t("receta.a_menudo", { que: list(often) }) : "",
    ...unc.slice(0, 2).map((u) => t("receta.dudoso", { palabra: u.span, que: list(mine(u.possible).filter((a) => !covered.has(a))) })),
    ex.length ? t("receta.exclusion", { que: ex.join(", ") }) : "",
    it.unknown ? t("receta.desconocido") : "",
  ].filter(Boolean);
  if (always.length || often.length) parts.push(t(mode === "menu" ? "receta.pregunta_restaurante" : "receta.revisa_receta"));
  if (parts.length) return { m, level: "ask", text: parts.join(" ") };
  return { m, level: "none", text: t("receta.no_aparece") };
}

const TONE: Record<Level, string> = { contains: "bg-tomate text-white", ask: "bg-azafran text-tinta", none: "bg-surface text-ink border-b-2 border-line" };
const RANK: Record<Level, number> = { contains: 0, ask: 1, none: 2 };

export default function Receta() {
  const members = useStore((s) => s.members);
  const lang = useLang();
  const [mode, setMode] = useState<Mode>("menu");
  const [text, setText] = useState("");
  const [who, setWho] = useState<string[]>(() => members.map((m) => m.id));
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = members.filter((m) => who.includes(m.id));

  const check = async (body = text, m = mode) => {
    if (!body.trim()) return;
    setBusy(true); setError(null);
    try {
      const r = await api.post<{ items: Item[] }>("/api/check-text", { text: body, mode: m });
      setItems(r.items);
      setTimeout(() => document.getElementById("receta-resultado")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const example = () => { const s = t(mode === "menu" ? "receta.ejemplo_carta" : "receta.ejemplo_receta"); setText(s); check(s, mode); };

  const rows = useMemo(() => (items ?? []).map((it) => {
    const lines = chosen.map((m) => readItem(it, m, mode)).sort((a, b) => RANK[a.level] - RANK[b.level]);
    const worst = lines.reduce<Level>((w, l) => (RANK[l.level] < RANK[w] ? l.level : w), "none");
    return { it, lines, worst };
  }), [items, chosen, mode]);
  const count = (l: Level) => rows.filter((r) => r.worst === l).length;

  return (
    <div>
      <PageHeader title={t("receta.titulo")} sub={t("receta.subtitulo")} />
      <div role="group" aria-label={t("receta.que_es")} className="mt-4 grid grid-cols-2 gap-1 rounded-2xl border-2 border-line bg-surface p-1">
        {(["menu", "recipe"] as Mode[]).map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => { setMode(m); setItems(null); }}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl font-semibold ${mode === m ? "bg-tinta text-white dark:bg-azafran dark:text-tinta" : ""}`}>
            <Icon name={m === "menu" ? "chef" : "recipe"} size={20} />{t(m === "menu" ? "receta.modo_carta" : "receta.modo_receta")}
          </button>
        ))}
      </div>

      <label htmlFor="receta-texto" className="mt-4 block font-semibold">{t(mode === "menu" ? "receta.pega_carta" : "receta.pega_receta")}</label>
      <textarea id="receta-texto" value={text} onChange={(e) => setText(e.target.value)} rows={7}
        placeholder={t(mode === "menu" ? "receta.placeholder_carta" : "receta.placeholder_receta")}
        className="mt-2 w-full rounded-2xl border-2 border-line bg-surface p-3 text-[17px] leading-relaxed placeholder:text-ink-soft" />
      {members.length > 1 && (
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto" role="group" aria-label={t("explorar.para_quien")}>
          {members.map((m) => {
            const on = who.includes(m.id);
            return (
              <button key={m.id} aria-pressed={on} onClick={() => setWho(on ? who.filter((x) => x !== m.id) : [...who, m.id])}
                className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border-2 py-1 pl-1 pr-3 font-semibold ${on ? "border-ink" : "border-line text-ink-soft line-through opacity-70"}`}>
                <Avatar m={m} size={28} />{m.name}
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Btn icon="check" onClick={() => check()} disabled={busy || !text.trim()} className="flex-1">{busy ? t("comun.cargando") : t("receta.comprobar")}</Btn>
        {!text && <button onClick={example} className="min-h-11 font-semibold underline decoration-2 underline-offset-4">{t("receta.probar_ejemplo")}</button>}
      </div>
      {members.length === 0 && (
        <p className="mt-3 rounded-2xl bg-azafran p-3 font-semibold text-tinta">{t("receta.sin_familia")}{" "}
          <button onClick={() => go("familia/nuevo")} className="underline decoration-2 underline-offset-4">{t("familia.anadir_persona")}</button></p>
      )}
      {error && <p role="alert" className="mt-3 rounded-2xl bg-tomate p-3 font-semibold text-white">{error}</p>}

      {items && (
        <section id="receta-resultado" className="mt-6 scroll-mt-16" aria-live="polite">
          {mode === "menu" && (
            <div className="grid grid-cols-3 gap-2">
              {(["contains", "ask", "none"] as Level[]).map((l) => (
                <div key={l} className={`rounded-2xl p-3 ${l === "none" ? "border-2 border-line bg-surface" : TONE[l]}`}>
                  <p className="font-display text-[34px] font-extrabold leading-none">{fmtNum(count(l))}</p>
                  <p className="mt-1 text-sm font-semibold leading-tight">{t(`receta.resumen_${l}` as const)}</p>
                </div>
              ))}
            </div>
          )}
          <ul className="mt-4 space-y-3">
            {rows.map(({ it, lines, worst }, i) => (
              <li key={i} className="overflow-hidden rounded-[22px] border-2 border-line bg-surface">
                <div className={`flex items-start gap-2 px-4 py-3 ${TONE[worst]}`}>
                  <Icon name={worst === "contains" ? "alert" : "info"} size={22} className="mt-0.5 shrink-0" />
                  <p className="min-w-0">
                    <span data-i18n-skip className={`block font-display font-extrabold leading-snug tracking-tight ${mode === "menu" ? "text-[20px]" : "line-clamp-3 text-[17px]"}`}>{it.text}</span>
                    {it.unknown && <span className="block text-sm font-semibold">{t("receta.desconocido_corto")}</span>}
                  </p>
                </div>
                <ul className="divide-y-2 divide-line">
                  {lines.map((l) => (
                    <li key={l.m.id} className="flex items-start gap-3 px-4 py-3">
                      <Avatar m={l.m} size={30} />
                      <span className="min-w-0 flex-1"><b>{l.m.name}.</b> {l.text}</span>
                      {l.level !== "none" && <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${TONE[l.level]}`}><Icon name={l.level === "contains" ? "alert" : "info"} size={16} /></span>}
                    </li>
                  ))}
                  {lines.length === 0 && <li className="px-4 py-3 text-ink-soft">{fmtList([...it.contains, ...it.typical].map(allergenLower)) || t("receta.no_aparece")}</li>}
                </ul>
                {it.dishes.length > 0 && (
                  <p className="flex flex-wrap items-center gap-1.5 border-t-2 border-line px-4 py-2 text-sm text-ink-soft">
                    {lang === "es" ? t("receta.receta_tipica_texto", { plato: it.dishes[0].dish, receta: it.dishes[0].receta }) : t("receta.receta_tipica", { plato: it.dishes[0].dish })}
                    {it.dishes[0].allergens.map((a) => <AllergenIcon key={a} allergen={a} size={16} aria-label={allergenLower(a)} />)}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-5 rounded-2xl bg-surface p-4 text-sm text-ink-soft">{t(mode === "menu" ? "receta.nota_carta" : "receta.nota_receta")}</p>
          {mode === "menu" && chosen.length > 0 && (
            <Btn kind="secondary" icon="card" className="mt-3 w-full" onClick={() => go(`tarjeta/${chosen[0].id}`)}>{t("receta.ensenar_tarjeta")}</Btn>
          )}
        </section>
      )}
    </div>
  );
}

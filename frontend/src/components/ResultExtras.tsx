import { useEffect, useMemo, useState } from "react";
import type { CategoryPrior, Freshness, Highlight, History, TraceHint } from "../types";
import { api, ApiError } from "../lib/api";
import { allergenName } from "../lib/labels";
import { Mono, Section } from "./ui";

export type Lang = "en" | "es";

const TONE = {
  contains: { stroke: "var(--color-danger)", rule: "border-l-danger", word: "Contains" },
  may_contain: { stroke: "var(--color-caution)", rule: "border-l-caution", word: "May contain" },
  info: { stroke: "var(--color-ink-soft)", rule: "border-l-rule-strong", word: "Check" },
} as const;

/** The label photo with every word we acted on outlined where it was printed. */
export function PhotoEvidence({ photo, highlights, lang }: { photo: Blob; highlights: Highlight[]; lang: Lang }) {
  const url = useMemo(() => URL.createObjectURL(photo), [photo]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const [sel, setSel] = useState<string | null>(null);
  const ordered = [...highlights].sort((a, b) => order(a) - order(b));
  const es = lang === "es";
  return (
    <Section title={es ? "En tu foto" : "On your photo"} aside={highlights.length ? (es ? "Toca una marca" : "Tap a mark to see why") : undefined}>
      <figure className="overflow-hidden rounded-[3px] border-2 border-ink bg-ink">
        <div className="relative">
          <img src={url} alt={es ? "Tu foto de la etiqueta" : "Your photo of the label"} className="block h-auto w-full" />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
            {highlights.map((h) => {
              const t = TONE[h.tone];
              const on = sel === h.id;
              const dim = sel !== null && !on;
              return h.polys.map((poly, i) => (
                <polygon key={`${h.id}-${i}`} points={poly.map(([x, y]) => `${x},${y}`).join(" ")}
                  onClick={() => setSel(on ? null : h.id)}
                  style={{ fill: t.stroke, fillOpacity: on ? 0.28 : 0.14, stroke: t.stroke, strokeWidth: on ? 3 : 2,
                           strokeDasharray: h.tone === "info" ? "4 3" : undefined, opacity: dim ? 0.25 : 1, cursor: "pointer" }}
                  vectorEffect="non-scaling-stroke" className="transition-opacity duration-200 motion-reduce:transition-none" />
              ));
            })}
          </svg>
        </div>
      </figure>
      {highlights.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">{es ? "No marcamos ninguna palabra en la foto." : "Nothing on the photo needed marking."}</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {ordered.map((h) => {
            const t = TONE[h.tone];
            const on = sel === h.id;
            return (
              <li key={h.id}>
                <button onClick={() => setSel(on ? null : h.id)} aria-expanded={on}
                  className={`flex min-h-11 w-full flex-col items-start border border-rule border-l-4 bg-sheet px-3 py-2 text-left text-sm ${t.rule} ${on ? "border-ink" : ""}`}>
                  <span className="flex w-full items-baseline justify-between gap-3">
                    <span><Mono>“{h.text.replace(/[,.;:]+$/, "")}”</Mono></span>
                    <span className="shrink-0 text-xs text-ink-faint">
                      {h.allergen ? `${t.word} · ${allergenName(h.allergen)}` : h.kind === "additive" ? (es ? "Aditivo" : "Additive") : t.word}
                    </span>
                  </span>
                  {on && h.explain && <span className="mt-1 text-ink-soft">{h.explain[lang]}</span>}
                  {on && (h.approximate || h.uncertain) && (
                    <span className="mt-1 text-xs text-caution-ink">
                      {h.uncertain ? (es ? "Lectura dudosa: compruébala en el envase." : "Unsure reading: check it on the pack.")
                        : (es ? "Posición aproximada." : "Position on the photo is approximate.")}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const order = (h: Highlight) => ({ contains: 0, may_contain: 1, info: 2 })[h.tone] * 10 + (h.kind === "additive" ? 5 : 0);

/** "This record may be outdated", with reasons and an on-demand look at the edit history. */
export function FreshnessNote({ f, barcode, lang }: { f: Freshness; barcode: string; lang: Lang }) {
  const [hist, setHist] = useState<{ busy: boolean; data?: History; error?: string }>({ busy: false });
  const es = lang === "es";
  const shown = f.reasons.filter((r) => r.severity !== "low");
  const load = async () => {
    setHist({ busy: true });
    try { setHist({ busy: false, data: await api.history(barcode) }); }
    catch (e) { setHist({ busy: false, error: e instanceof ApiError ? e.message : String(e) }); }
  };
  return (
    <div className={`text-sm ${f.possibly_outdated ? "border-l-4 border-caution bg-caution-tint px-3 py-2" : "text-ink-faint"}`}>
      {f.possibly_outdated && <p className="font-medium">{es ? "Puede que esta ficha esté desactualizada" : "This record may be out of date"}</p>}
      {shown.map((r) => <p key={r.code} className="text-ink-soft">{r[lang]}</p>)}
      <p className={f.possibly_outdated ? "mt-1 text-xs text-ink-faint" : "text-xs"}>
        {f.last_modified && <>{es ? "Ficha editada por última vez el " : "Database record last edited "}{f.last_modified}. </>}
        {f.history_available && !hist.data && (
          <button onClick={load} disabled={hist.busy} className="inline-flex min-h-11 items-center underline underline-offset-2">
            {hist.busy ? (es ? "Leyendo el historial…" : "Reading the edit history…") : (es ? "Ver cuándo cambiaron sus alérgenos" : "See when its allergens last changed")}
          </button>
        )}
      </p>
      {hist.data && <p className="mt-1 text-ink-soft">{es ? hist.data.message_es : hist.data.message_en}</p>}
      {hist.error && <p className="mt-1 text-danger">{hist.error}</p>}
    </div>
  );
}

/** Model hints and category statistics: reasons to look for a "may contain" line the text didn't have. */
export function CheckOnPack({ hints, prior, lang }: { hints: TraceHint[]; prior: CategoryPrior | null | undefined; lang: Lang }) {
  const es = lang === "es";
  const items = prior?.items ?? [];
  if (!hints.length && !items.length) return null;
  const prec = hints.map((h) => h.precision_on_test).filter((p): p is number => p != null);
  return (
    <Section title={es ? "Mira también el envase" : "Worth checking on the pack"} aside={es ? "No está en el texto" : "Not in the text we read"}>
      <ul className="space-y-2">
        {hints.map((h) => (
          <li key={`h-${h.allergen}`} className="border border-rule border-l-4 border-l-caution bg-sheet px-3 py-2 text-sm">
            <p className="font-medium">{allergenName(h.allergen)}</p>
            <p className="text-ink-soft">{h[lang]}</p>
          </li>
        ))}
        {items.map((i) => (
          <li key={`p-${i.allergen}`} className="flex gap-3 border border-rule bg-sheet px-3 py-2 text-sm">
            <span className="w-12 shrink-0 text-right font-display text-xl leading-tight">{Math.round(i.may_pct)}%</span>
            <span className="text-ink-soft">{i[lang]}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-faint">
        {hints.length > 0 && (es
          ? `Los avisos ámbar vienen de un modelo entrenado con Open Food Facts España; con marcas nuevas acertó en torno al ${pct(prec)} de las veces. `
          : `Amber hints come from a model trained on Open Food Facts Spain; on brands it had not seen, about ${pct(prec)} of them matched a real warning. `)}
        {items.length > 0 && (es ? "Los porcentajes son de la categoría, no de este producto. " : "Percentages describe the category, not this product. ")}
        {es ? "Nada de esto cambia el resultado." : "None of this changes the result."}
      </p>
    </Section>
  );
}

function pct(ps: number[]) {
  if (!ps.length) return "?";
  const lo = Math.round(100 * Math.min(...ps)), hi = Math.round(100 * Math.max(...ps));
  return lo === hi ? `${lo}%` : `${lo}–${hi}%`;
}

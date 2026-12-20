import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { back } from "../lib/router";
import { fmtDate, fmtNum, fmtPct, t } from "../i18n";
import { Icon } from "../components/Icons";
import { errorText, IconButton, ListSkeleton, SectionTitle } from "../components/kit";

interface Agg { n_cases: number; expected: number; caught: number; recall: number; false_alarm_rate: number }
interface Res {
  generated_at: string; summary: { ai_text: Agg; baseline_text: Agg };
  by_language: Record<string, { ai: Agg; baseline: Agg }>;
  travel?: { n_cases: number; by_language: Record<string, { ai: Agg; baseline: Agg }> } | null;
}
const LANG_KEY: Record<string, "idioma.es" | "idioma.en" | "idioma.fr" | "idioma.it" | "idioma.de" | "idioma.pt"> =
  { es: "idioma.es", en: "idioma.en", fr: "idioma.fr", it: "idioma.it", de: "idioma.de", pt: "idioma.pt" };

/** «Cómo lo medimos»: the last benchmark run, straight from eval/results/latest.json. */
export default function Benchmark() {
  const [r, setR] = useState<Res | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.get<Res>("/api/eval/latest").then(setR).catch((e) => setError(errorText(e))); }, []);
  const pct = (x: number) => fmtPct(x * 100);

  return (
    <div>
      <div className="flex items-center gap-2 pt-3">
        <IconButton name="back" label={t("comun.volver")} onClick={() => back("ajustes")} />
        <h1 className="font-display text-[30px] font-extrabold tracking-tight">{t("bench.titulo")}</h1>
      </div>
      <p className="mt-1 text-[17px]">{t("bench.texto")}</p>
      {error && <p role="alert" className="mt-4 rounded-2xl bg-tomate p-4 font-semibold text-white">{error}</p>}
      {!r ? !error && <div className="mt-4"><ListSkeleton rows={4} /></div> : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <Big n={pct(r.summary.ai_text.recall)} label={t("bench.deteccion")} tone="bg-tinta text-white dark:bg-azafran dark:text-tinta" />
            <Big n={pct(r.summary.ai_text.false_alarm_rate)} label={t("bench.falsas")} tone="border-2 border-line bg-surface" />
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            {t("bench.detalle", { n: fmtNum(r.summary.ai_text.n_cases), a: fmtNum(r.summary.ai_text.caught), b: fmtNum(r.summary.ai_text.expected),
              base: pct(r.summary.baseline_text.recall), fecha: fmtDate(Date.parse(r.generated_at), { day: "numeric", month: "long" }) })}
          </p>
          <SectionTitle>{t("bench.por_idioma")}</SectionTitle>
          <table className="w-full border-separate border-spacing-y-1.5 text-left">
            <thead><tr className="text-sm text-ink-soft">
              <th className="font-semibold">{t("bench.idioma")}</th><th className="font-semibold">{t("bench.casos")}</th>
              <th className="font-semibold">{t("bench.ojo")}</th><th className="font-semibold">{t("bench.palabras_clave")}</th>
            </tr></thead>
            <tbody>
              {[...Object.entries(r.by_language), ...Object.entries(r.travel?.by_language ?? {})].map(([l, v]) => (
                <tr key={l} className="bg-surface">
                  <td className="rounded-l-xl py-2.5 pl-3 font-semibold">{t(LANG_KEY[l])}</td>
                  <td>{fmtNum(v.ai.n_cases)}</td>
                  <td className="font-display text-lg font-extrabold">{pct(v.ai.recall)}</td>
                  <td className="rounded-r-xl text-ink-soft">{pct(v.baseline.recall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-sm text-ink-soft">{t("bench.viaje_nota", { n: fmtNum(r.travel?.n_cases ?? 0) })}</p>
          <div className="mt-5 flex gap-3 rounded-2xl bg-azafran p-4 text-tinta">
            <Icon name="info" size={22} className="mt-0.5 shrink-0" />
            <p>{t("bench.limites")}</p>
          </div>
        </>
      )}
    </div>
  );
}

function Big({ n, label, tone }: { n: string; label: string; tone: string }) {
  return (
    <div className={`rounded-[22px] p-4 ${tone}`}>
      <p className="font-display text-[44px] font-extrabold leading-none tracking-tight">{n}</p>
      <p className="mt-1 font-semibold leading-tight">{label}</p>
    </div>
  );
}

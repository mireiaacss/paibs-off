import { lazy, Suspense, useState } from "react";
import { go, useRoute } from "../lib/router";
import { toggleActive, useStore } from "../lib/store";
import { runScan } from "../lib/scan";
import { t } from "../i18n";
import type { Key } from "../i18n/es";
import type { Quality } from "../types";
import { Icon, Logo } from "../components/Icons";
import { Avatar, Btn, errorText } from "../components/kit";
import { LabelCapture } from "../components/LabelCapture";

const BarcodeScanner = lazy(() => import("../components/BarcodeScanner").then((m) => ({ default: m.BarcodeScanner })));
type Mode = "codigo" | "foto" | "texto";

export function Escanear() {
  const route = useRoute();
  const [mode, setMode] = useState<Mode>((route.query.get("modo") as Mode) || "codigo");
  const forBarcode = route.query.get("codigo") ?? undefined;   // photo to cross-check a database record
  const [busy, setBusy] = useState<null | string>(null);
  const [error, setError] = useState<string | null>(null);
  const [retake, setRetake] = useState<Quality | null>(null);
  const [text, setText] = useState("");

  const submit = async (input: { barcode?: string; image?: Blob; text?: string }, label: string) => {
    setBusy(label); setError(null); setRetake(null);
    const out = await runScan(input);
    setBusy(null);
    if (out.kind === "ok") go(`resultado/${out.record.id}?reveal=1`, { replace: true });
    else if (out.kind === "retake") setRetake(out.quality);
    else if (out.kind === "unreadable") setError(t("escanear.ilegible"));
    else setError(errorText(out.error));
  };

  if (busy) return <Working label={busy} />;

  return (
    <div className="pt-4">
      <h1 className="display text-[42px]">{forBarcode ? t("escanear.titulo_cruce") : t("escanear.titulo")}</h1>
      <WhoFor />
      <div role="tablist" aria-label={t("escanear.metodo")} className="mt-4 grid grid-cols-3 gap-1 rounded-2xl border-[2.5px] border-tinta bg-surface p-1 dark:border-line">
        {(["codigo", "foto", "texto"] as Mode[]).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(null); setRetake(null); }}
            className={`min-h-11 rounded-xl font-display text-[15px] font-extrabold tracking-tight ${mode === m ? "bg-tinta text-white dark:bg-azafran dark:text-tinta" : "text-ink"}`}>
            {t(`escanear.modo_${m}` as Key)}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-2xl border-[2.5px] border-tinta bg-tomate p-4 font-semibold text-white">{error}</div>
      )}
      {retake && (
        <div role="alert" className="mt-4 rounded-2xl border-[2.5px] border-tinta bg-azafran p-4 text-tinta">
          <p className="font-display text-xl font-extrabold">{t("escanear.repite_foto")}</p>
          <ul className="mt-1 list-disc pl-5">{retake.issues.map((i) => <li key={i.code}>{t(`calidad.${i.code}` as Key)}</li>)}</ul>
        </div>
      )}

      <div className="mt-4">
        {mode === "codigo" && (
          <Suspense fallback={<div className="skeleton aspect-[3/4] w-full !rounded-[28px]" />}>
            <BarcodeScanner onDetected={(code) => submit({ barcode: code }, t("escanear.buscando"))} />
          </Suspense>
        )}
        {mode === "foto" && <LabelCapture onCapture={(b) => submit({ image: b, barcode: forBarcode }, t("escanear.leyendo"))} />}
        {mode === "texto" && (
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) void submit({ text }, t("escanear.analizando")); }} className="space-y-3">
            <label htmlFor="ing" className="font-semibold">{t("escanear.pega_ingredientes")}</label>
            <textarea id="ing" value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder={t("escanear.ejemplo_texto")}
              className="w-full rounded-2xl border-2 border-line bg-surface p-4 leading-relaxed placeholder:text-ink-soft" />
            <Btn type="submit" icon="check" className="w-full" disabled={!text.trim()}>{t("escanear.comprobar")}</Btn>
          </form>
        )}
      </div>
    </div>
  );
}

function WhoFor() {
  const members = useStore((s) => s.members);
  const active = useStore((s) => s.activeIds);
  if (!members.length) {
    return (
      <button onClick={() => go("familia/nuevo")} className="mt-3 flex min-h-11 items-center gap-2 font-semibold underline decoration-2 underline-offset-4">
        <Icon name="plus" size={18} />{t("escanear.anade_familia")}
      </button>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={t("escanear.para_quien")}>
      <span className="text-sm font-semibold text-ink-soft">{t("escanear.para_quien")}</span>
      {members.map((m) => {
        const on = active.includes(m.id);
        return (
          <button key={m.id} onClick={() => toggleActive(m.id)} aria-pressed={on}
            className={`flex min-h-11 items-center gap-2 rounded-full border-2 py-1 pl-1 pr-3 font-semibold ${on ? "border-tinta bg-surface dark:border-white" : "border-line text-ink-soft line-through opacity-70"}`}>
            <Avatar m={m} size={30} />{m.name}
          </button>
        );
      })}
    </div>
  );
}

function Working({ label }: { label: string }) {
  return (
    <div className="grid min-h-[70dvh] place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center text-center">
        <span className="relative grid h-28 w-28 place-items-center rounded-[32px] bg-chrome text-azafran">
          <Logo size={64} className="animate-pulse motion-reduce:animate-none" />
        </span>
        <p className="display mt-5 text-3xl">{label}</p>
        <p className="mt-2 max-w-xs text-ink-soft">{t("escanear.espera")}</p>
      </div>
    </div>
  );
}

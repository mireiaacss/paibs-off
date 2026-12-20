import { lazy, Suspense, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { ProfilesStore } from "../lib/useProfiles";
import type { Product, Quality, ScanResult } from "../types";
import { LabelCapture } from "../components/LabelCapture";
import { Mono, Spinner } from "../components/ui";
import { ResultView } from "./ResultView";

// The barcode decoder (zxing) is ~400 kB; load it only when the scanner opens
const BarcodeScanner = lazy(() => import("../components/BarcodeScanner").then((m) => ({ default: m.BarcodeScanner })));

type Mode = "barcode" | "label" | "text";
type Step =
  | { s: "capture" }
  | { s: "looking-up"; code: string }
  | { s: "product"; product: Product }
  | { s: "photo"; product: Product | null }
  | { s: "retake"; product: Product | null; quality: Quality }
  | { s: "analysing"; label: string }
  | { s: "result"; result: ScanResult; product: Product | null; photo?: Blob | null }
  | { s: "error"; message: string };

const MODES: { id: Mode; label: string }[] = [
  { id: "barcode", label: "Barcode" }, { id: "label", label: "Label photo" }, { id: "text", label: "Type ingredients" },
];

const EXAMPLE = "Harina de trigo, azúcar, aceite de girasol, suero lácteo en polvo, caseinato sódico, lecitina de soja, aromas. Puede contener trazas de frutos de cáscara.";

export function ScanView({ store, sensitivity }: { store: ProfilesStore; sensitivity: string }) {
  const [mode, setMode] = useState<Mode>("barcode");
  const [step, setStep] = useState<Step>({ s: "capture" });
  const [text, setText] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const ids = store.active.map((p) => p.id).filter((id) => !id.startsWith("local"));

  const fail = (e: unknown) => setStep({ s: "error", message: e instanceof ApiError ? e.message : "Something went wrong. Try again." });

  const lookUp = async (code: string) => {
    setStep({ s: "looking-up", code });
    try {
      setStep({ s: "product", product: await api.barcode(code) });
    } catch (e) { fail(e); }
  };

  const runScan = async (opts: { barcode?: string; image?: Blob; text?: string }, label: string, product: Product | null) => {
    setStep({ s: "analysing", label });
    try {
      const result = await api.scan({ ...opts, profileIds: ids, sensitivity });
      if (result.status === "retake") setStep({ s: "retake", product, quality: result.quality! });
      else if (result.status === "unreadable") setStep({ s: "error", message: "We couldn't read any text in that photo. Retake it closer, or type the ingredients." });
      else setStep({ s: "result", result, product, photo: opts.image ?? null });
    } catch (e) { fail(e); }
  };

  const onPhoto = async (blob: Blob, product: Product | null) => {
    setPhotoBusy(true);
    try {
      const q = await api.quality(blob);
      if (!q.ok) { setStep({ s: "retake", product, quality: q }); return; }
      await runScan({ image: blob, barcode: product?.found ? product.barcode : undefined }, "Reading the label…", product);
    } catch (e) { fail(e); } finally { setPhotoBusy(false); }
  };

  const reset = () => { setStep({ s: "capture" }); };
  const switchMode = (m: Mode) => { setMode(m); setStep(m === "label" ? { s: "photo", product: null } : { s: "capture" }); };

  if (step.s === "result") {
    return <ResultView result={step.result} photo={step.photo} onReset={reset}
      onRecheck={(t) => runScan({ text: t, barcode: step.product?.found ? step.product.barcode : undefined }, "Checking your corrected text…", step.product)} />;
  }

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Scan method" className="grid grid-cols-3 rounded-[3px] border border-ink p-0.5">
        {MODES.map((m) => (
          <button key={m.id} role="tab" aria-selected={mode === m.id} onClick={() => switchMode(m.id)}
            className={`rounded-[2px] py-2 text-sm font-medium ${mode === m.id ? "bg-ink text-paper" : "text-ink"}`}>{m.label}</button>
        ))}
      </div>

      <ActiveFamily store={store} />

      {step.s === "error" && (
        <div role="alert" className="rounded-[3px] border-2 border-danger bg-danger-tint px-4 py-3">
          <p>{step.message}</p>
          <button onClick={reset} className="mt-2 text-sm font-medium underline underline-offset-2">Start again</button>
        </div>
      )}

      {mode === "barcode" && step.s === "capture" && (
        <Suspense fallback={<Spinner label="Starting the barcode reader…" />}><BarcodeScanner onDetected={lookUp} /></Suspense>
      )}
      {step.s === "looking-up" && <Spinner label={`Looking up ${step.code} in Open Food Facts…`} />}
      {step.s === "analysing" && <Spinner label={step.label} />}
      {step.s === "product" && (
        <ProductCard p={step.product} onPhoto={() => setStep({ s: "photo", product: step.product })} onReset={reset}
          onDbOnly={() => runScan({ barcode: step.product.barcode_validation.normalized || step.product.barcode }, "Checking the database record…", step.product)} />
      )}
      {(step.s === "photo" || step.s === "retake") && (
        <div className="space-y-3">
          {step.product?.found && <p className="text-sm">Cross-checking <strong className="font-semibold">{step.product.product_name}</strong> <Mono>{step.product.barcode}</Mono></p>}
          {step.s === "retake" && (
            <div role="alert" className="rounded-[3px] border-2 border-caution bg-caution-tint px-4 py-3 text-sm">
              <p className="font-display text-lg">Retake the photo</p>
              <ul className="mt-1 list-disc pl-5">{step.quality.issues.map((i) => <li key={i.code}>{i.message}</li>)}</ul>
              <p className="mt-2 font-mono text-xs text-ink-soft">sharpness {step.quality.metrics.sharpness} · contrast {step.quality.metrics.contrast} · {step.quality.metrics.width}×{step.quality.metrics.height}px</p>
            </div>
          )}
          <LabelCapture busy={photoBusy} onCapture={(b) => onPhoto(b, step.product)} />
        </div>
      )}
      {mode === "text" && step.s === "capture" && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void runScan({ text }, "Checking ingredients…", null); }}>
          <label htmlFor="ingr" className="block text-sm text-ink-soft">Paste or type the ingredient list, in English or Spanish, including any “may contain” line.</label>
          <textarea id="ingr" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE}
            className="w-full rounded-[3px] border border-rule-strong bg-sheet p-3 font-mono text-sm leading-relaxed placeholder:text-ink-faint" />
          <div className="flex gap-2">
            <button className="flex-1 rounded-[3px] bg-ink py-3 font-medium text-paper" disabled={!text.trim()}>Check ingredients</button>
            <button type="button" onClick={() => setText(EXAMPLE)} className="rounded-[3px] border border-ink px-4 py-3 text-sm">Use example</button>
          </div>
        </form>
      )}
    </div>
  );
}

function ActiveFamily({ store }: { store: ProfilesStore }) {
  if (!store.loaded) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-ink-faint">Checking for</span>
      {store.profiles.length === 0 && <span>all 14 EU allergens (add your family in the Family tab)</span>}
      {store.profiles.map((p) => {
        const on = store.activeIds.includes(p.id);
        return (
          <button key={p.id} onClick={() => store.toggleActive(p.id)} aria-pressed={on}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 ${on ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-soft line-through decoration-1"}`}>
            <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}
          </button>
        );
      })}
    </div>
  );
}

function ProductCard({ p, onPhoto, onDbOnly, onReset }: { p: Product; onPhoto: () => void; onDbOnly: () => void; onReset: () => void }) {
  if (!p.found) {
    return (
      <div className="space-y-3 rounded-[3px] border border-rule bg-sheet p-4">
        <p className="font-display text-lg">Not in Open Food Facts</p>
        <p className="text-sm text-ink-soft"><Mono>{p.barcode || p.barcode_validation.digits}</Mono> isn't in the database{p.error ? `: ${p.error}` : "."} Photograph the ingredient list instead.</p>
        <div className="flex gap-2">
          <button onClick={onPhoto} className="flex-1 rounded-[3px] bg-ink py-3 font-medium text-paper">Photograph the label</button>
          <button onClick={onReset} className="rounded-[3px] border border-ink px-4 py-3">Scan again</button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4 rounded-[3px] border border-rule bg-sheet p-4">
      <div className="flex gap-3">
        {p.image_url && <img src={p.image_url} alt="" className="h-20 w-20 shrink-0 rounded-[2px] border border-rule object-contain" />}
        <div className="min-w-0">
          <p className="font-display text-xl leading-tight">{p.product_name}</p>
          <p className="text-sm text-ink-faint">{p.brands}</p>
          <p className="mt-1 font-mono text-xs text-ink-soft">{p.barcode_validation.format} {p.barcode}{p.source !== "live" && ` · saved copy`}</p>
        </div>
      </div>
      {p.warning && <p className="text-sm text-caution-ink">{p.warning}</p>}
      <p className="text-sm text-ink-soft">For the most reliable check, photograph the ingredient panel. We'll compare it with this database record and warn you if they differ.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <button onClick={onPhoto} className="rounded-[3px] bg-ink py-3 font-medium text-paper">Photograph the label</button>
        <button onClick={onDbOnly} disabled={!p.ingredients_text} className="rounded-[3px] border border-ink py-3 font-medium">
          {p.ingredients_text ? "Use the database record only" : "No ingredients in the database"}</button>
      </div>
    </div>
  );
}

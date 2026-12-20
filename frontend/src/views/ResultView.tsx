import { useState } from "react";
import type { Additive, Alternative, CrossCheck, Explain, Finding, ScanResult, Trigger } from "../types";
import { CheckOnPack, FreshnessNote, PhotoEvidence, type Lang } from "../components/ResultExtras";
import { STAGE_LABEL, VERDICT, allergenName } from "../lib/labels";
import { Mono, Section } from "../components/ui";

const NUTRI_BG: Record<string, string> = { a: "#1E7B3A", b: "#7AA834", c: "#E8B520", d: "#E07A1F", e: "#C83A24" };

export function ResultView({ result, photo, onRecheck, onReset }: {
  result: ScanResult; photo?: Blob | null; onRecheck: (text: string) => void; onReset: () => void;
}) {
  const v = result.verdict!;
  const r = result.report!;
  const product = result.product?.found ? result.product : null;
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("labelcheck.lang") as Lang) || "en");
  const switchLang = () => { const l = lang === "en" ? "es" : "en"; setLang(l); localStorage.setItem("labelcheck.lang", l); };
  // explanation for a trigger = the explanation of the evidence it came from
  const explainFor = (t: Trigger): Explain | null | undefined =>
    r.findings.flatMap((f) => f.evidence).find((e) => e.allergen === t.allergen && e.span === t.span)?.explain;
  return (
    <div className="space-y-7 pb-6">
      <div className="-mb-4 flex justify-end">
        <button onClick={switchLang} className="min-h-11 text-sm underline underline-offset-2" lang={lang === "en" ? "es" : "en"}>
          {lang === "en" ? "Ver explicaciones en español" : "Show explanations in English"}</button>
      </div>
      <DispensingLabel result={result} lang={lang} />
      {result.crosscheck && result.crosscheck.status !== "unavailable" && <CrossCheckBanner c={result.crosscheck} />}
      {result.crosscheck?.status === "unavailable" && product && (
        <p className="rounded-[3px] border border-rule bg-sheet px-4 py-3 text-sm text-ink-soft">{result.crosscheck.message}</p>
      )}
      {r.language.warning && (
        <p className="rounded-[3px] border-l-4 border-caution bg-caution-tint px-4 py-3 text-sm" role="alert">{r.language.warning}</p>
      )}

      {photo && result.input_mode === "photo" && <PhotoEvidence photo={photo} highlights={result.highlights ?? []} lang={lang} />}

      {v.personal_triggers.length > 0 && (
        <Section title="Your family's triggers">
          <ul className="divide-y divide-rule rounded-[3px] border border-rule bg-sheet">
            {v.personal_triggers.map((t, i) => <TriggerRow key={i} t={t} explain={explainFor(t)} lang={lang} />)}
          </ul>
        </Section>
      )}

      <Section title="Allergens on this label" aside={<>EU 14 · {r.item_count} ingredients read</>}>
        <Findings findings={r.findings} />
        {r.false_friends_ignored.length > 0 && (
          <p className="mt-3 text-sm text-ink-soft">
            Recognised as not allergens: {r.false_friends_ignored.map((f, i) => <span key={f}>{i > 0 && ", "}<em>{f}</em></span>)}.
          </p>
        )}
      </Section>

      {r.review_flags.filter((f) => f.kind !== "language").length > 0 && (
        <Section title="Check these on the pack" aside="Not read with confidence">
          <ul className="space-y-2">
            {r.review_flags.filter((f) => f.kind !== "language").map((f, i) => (
              <li key={i} className="rounded-[3px] border border-rule bg-sheet px-4 py-3 text-sm">
                {f.span && <p className="font-mono text-[0.85em]">{f.span}</p>}
                <p className="text-ink-soft">{f.message}</p>
                {f.possible_allergens.length > 0 && f.possible_allergens.length < 14 && (
                  <p className="mt-1 text-xs text-caution-ink">Could hide: {f.possible_allergens.map(allergenName).join(", ")}</p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <CheckOnPack hints={result.trace_hints ?? []} prior={result.category_prior} lang={lang} />

      <IngredientText result={result} onRecheck={onRecheck} />
      {result.additives && result.additives.length > 0 && <Additives list={result.additives} lang={lang} />}

      <Section title="Processing level">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {result.nova?.group ? (
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-[3px] border-2 border-ink font-mono text-lg">{result.nova.group}</span>
              <span>NOVA group {result.nova.group}{result.nova.estimated ? " · estimated from ingredients" : " · Open Food Facts"}
                <br /><span className="text-ink-faint">{["", "Unprocessed or minimally processed", "Processed culinary ingredient", "Processed food", "Ultra-processed food"][result.nova.group]}</span></span>
            </div>
          ) : <span className="text-ink-faint">Not enough information to estimate.</span>}
          {product?.nutriscore_grade && NUTRI_BG[product.nutriscore_grade] && (
            <span className="flex items-center gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-[3px] font-mono text-lg font-medium text-white" style={{ background: NUTRI_BG[product.nutriscore_grade] }}>
                {product.nutriscore_grade.toUpperCase()}</span>Nutri-Score
            </span>
          )}
        </div>
        {result.nova?.estimated && result.nova.markers.length > 0 && (
          <p className="mt-2 text-xs text-ink-faint">Markers: <Mono>{result.nova.markers.join(" · ")}</Mono></p>
        )}
      </Section>

      {result.alternatives && <Alternatives a={result.alternatives} />}

      <details className="border-t border-rule pt-4 text-sm text-ink-soft">
        <summary className="cursor-pointer">How this result was produced</summary>
        <ul className="mt-3 space-y-1 font-mono text-xs">
          {r.stages.map((s) => <li key={s.name}>{s.status === "ran" ? "●" : "○"} {s.name}: {s.detail}</li>)}
          {result.ocr?.engine && <li>● ocr: {result.ocr.engine}{result.ocr.confidence != null && ` (mean confidence ${(result.ocr.confidence * 100).toFixed(0)}%)`}</li>}
          {result.timings && <li>⏱ {Object.entries(result.timings).map(([k, ms]) => `${k.replace("_ms", "")} ${ms} ms`).join(" · ")}</li>}
        </ul>
      </details>

      <button onClick={onReset} className="w-full rounded-[3px] bg-ink py-3 font-medium text-paper">Scan another product</button>
    </div>
  );
}

function DispensingLabel({ result, lang }: { result: ScanResult; lang: Lang }) {
  const v = result.verdict!;
  const style = VERDICT[v.overall];
  const p = result.product?.found ? result.product : null;
  return (
    <article className={`perforated border-2 border-ink bg-sheet`} aria-live="polite">
      <div className={`flex items-center justify-between gap-3 px-4 py-2 ${style.bg} ${style.fg}`}>
        <span className="font-mono text-sm font-medium tracking-wide">{style.badge}</span>
        <span className="font-mono text-xs opacity-90">{p ? p.barcode : result.input_mode === "photo" ? "label photo" : "typed list"}</span>
      </div>
      <div className="space-y-4 px-4 pb-6 pt-4">
        {p && (
          <div className="flex gap-3">
            {p.image_url && <img src={p.image_url} alt="" className="h-16 w-16 shrink-0 rounded-[2px] border border-rule object-contain" />}
            <div className="min-w-0">
              <p className="truncate font-medium">{p.product_name}</p>
              <p className="truncate text-sm text-ink-faint">{[p.brands, p.quantity].filter(Boolean).join(", ")}</p>
              {p.source !== "live" && <p className="text-xs text-caution-ink">Saved copy of the database record ({p.source})</p>}
            </div>
          </div>
        )}
        {p && result.freshness && <FreshnessNote f={result.freshness} barcode={p.barcode} lang={lang} />}
        <h1 className="text-[1.75rem]">{v.headline}</h1>
        <ul className="space-y-1.5">
          {v.members.map((m) => (
            <li key={m.profile_id} className="flex items-center justify-between gap-3 border-b border-dashed border-rule pb-1.5 text-sm">
              <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: m.color }} />{m.name}</span>
              <span className={`rounded-[2px] px-2 py-0.5 font-mono text-[11px] ${VERDICT[m.verdict].bg} ${VERDICT[m.verdict].fg}`}>{VERDICT[m.verdict].badge}</span>
            </li>
          ))}
        </ul>
        {v.overall === "NO_DETECTED_TRIGGERS" && (
          <p className="text-sm text-ink-soft">We found none of your family's allergens in the text we read. This is not a guarantee: recipes change and text can be misread.</p>
        )}
        {v.overall === "UNCERTAIN" && v.sensitivity === "maximum" && (
          <p className="text-sm text-ink-soft">Maximum caution is on, so unclear ingredients count against the product.</p>
        )}
      </div>
    </article>
  );
}

function CrossCheckBanner({ c }: { c: CrossCheck }) {
  if (c.status === "agree") {
    return <p className="rounded-[3px] border border-rule bg-sheet px-4 py-3 text-sm"><strong className="font-semibold">Label and database match.</strong> {c.message}</p>;
  }
  const severe = c.status === "disagree";
  return (
    <div role="alert" className={`rounded-[3px] border-2 px-4 py-3 ${severe ? "border-danger bg-danger-tint" : "border-caution bg-caution-tint"}`}>
      <p className="font-display text-lg">{severe ? "The label and the database disagree" : "The label wording differs from the database"}</p>
      <p className="mt-1 text-sm">{c.message}</p>
      {c.ingredient_similarity != null && <p className="mt-1 text-xs text-ink-soft">Ingredient overlap <Mono>{(c.ingredient_similarity * 100).toFixed(0)}%</Mono></p>}
    </div>
  );
}

function TriggerRow({ t, explain, lang }: { t: Trigger; explain?: Explain | null; lang: Lang }) {
  const tone = t.section === "contains" ? "bg-danger text-white" : "bg-caution text-ink";
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className={`mt-0.5 shrink-0 rounded-[2px] px-1.5 py-0.5 font-mono text-[11px] ${tone}`}>{t.section === "contains" ? "CONTAINS" : "MAY CONTAIN"}</span>
      <div className="min-w-0 text-sm">
        <p><strong className="font-semibold">{t.profile_name}</strong> · {t.kind === "custom" ? `your exclusion "${t.label}"` : allergenName(t.allergen!)}</p>
        <p className="text-ink-soft"><Mono>“{t.span}”</Mono>{t.matched_term.toLowerCase() !== t.span.toLowerCase() && <> → <Mono>{t.matched_term}</Mono></>}
          <span className="text-ink-faint"> · {STAGE_LABEL[t.stage] ?? t.stage} · <Mono>{t.confidence.toFixed(2)}</Mono>{t.uncertain && " · unsure"}</span></p>
        {explain && <p className="mt-1 text-ink-soft" lang={lang}>{explain[lang]}</p>}
      </div>
    </li>
  );
}

function Findings({ findings }: { findings: Finding[] }) {
  if (!findings.length) return <p className="text-sm text-ink-soft">None of the 14 EU allergens were found in the text we read.</p>;
  const groups: [string, Finding[]][] = [["Contains", findings.filter((f) => f.section === "contains")], ["May contain", findings.filter((f) => f.section === "may_contain")]];
  return (
    <div className="space-y-4">
      {groups.filter(([, fs]) => fs.length).map(([title, fs]) => (
        <div key={title}>
          <p className="mb-2 text-sm font-medium">{title}</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {fs.map((f) => (
              <li key={f.allergen} className={`border border-rule border-l-4 bg-sheet px-3 py-2 ${f.section === "contains" ? "border-l-danger" : "border-l-caution"}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{allergenName(f.allergen)}</span>
                  <Mono className="text-ink-faint">{f.confidence.toFixed(2)}{f.uncertain ? " ?" : ""}</Mono>
                </div>
                <ul className="mt-1 space-y-0.5 text-xs text-ink-soft">
                  {f.evidence.slice(0, 3).map((e, i) => (
                    <li key={i}><Mono>“{e.span}”</Mono> · {STAGE_LABEL[e.stage]}{e.note && e.stage !== "off_tags" ? ` · ${e.note}` : ""}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function IngredientText({ result, onRecheck }: { result: ScanResult; onRecheck: (t: string) => void }) {
  const [text, setText] = useState(result.ingredient_text ?? "");
  const fromPhoto = result.input_mode === "photo";
  return (
    <Section title={fromPhoto ? "Text read from your photo" : "Ingredient text"} aside={fromPhoto ? "Fix any misread words" : undefined}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4}
        className="w-full rounded-[3px] border border-rule-strong bg-sheet p-3 font-mono text-sm leading-relaxed" aria-label="Ingredient text" />
      {text !== result.ingredient_text && (
        <button onClick={() => onRecheck(text)} className="mt-2 rounded-[3px] border border-ink px-4 py-2 text-sm font-medium">Check the corrected text</button>
      )}
      {result.off_text && result.label_text && (
        <details className="mt-2 text-sm text-ink-soft">
          <summary className="cursor-pointer">Database ingredient text</summary>
          <p className="mt-2 font-mono text-xs leading-relaxed">{result.off_text}</p>
        </details>
      )}
    </Section>
  );
}

function Additives({ list, lang }: { list: Additive[]; lang: Lang }) {
  return (
    <Section title="Additives">
      <ul className="divide-y divide-rule rounded-[3px] border border-rule bg-sheet">
        {list.map((a) => (
          <li key={a.code} className="px-4 py-3">
            <div className="flex items-baseline gap-3">
              <Mono className="w-16 shrink-0 font-medium">{a.code}</Mono>
              <span className="font-medium">{lang === "en" ? a.name_en : a.name_es}</span>
              {a.attention !== "info" && (
                <span className={`ml-auto shrink-0 text-xs ${a.attention === "attention" ? "text-danger" : "text-caution-ink"}`}>
                  {a.allergen_link && ["is_allergen", "derived_from"].includes(a.allergen_link.relation) ? `${allergenName(a.allergen_link.allergen)} link` : a.attention === "attention" ? "Labelling rule" : "Worth knowing"}
                </span>
              )}
            </div>
            <p className="mt-1 pl-19 text-sm text-ink-soft">{lang === "en" ? a.explanation_en : a.explanation_es}
              {a.efsa_evaluation_url && <> <a href={a.efsa_evaluation_url} target="_blank" rel="noreferrer" className="underline underline-offset-2">EFSA opinion</a></>}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Alternatives({ a }: { a: NonNullable<ScanResult["alternatives"]> }) {
  return (
    <Section title="Alternatives for your family" aside={a.source === "local" ? "From the saved Spain list, works offline"
      : a.source?.includes("live") ? "Searched Open Food Facts live" : a.categories[0]?.split(":")[1]?.replace(/-/g, " ")}>
      {a.alternatives.length === 0 ? (
        <p className="text-sm text-ink-soft">{a.message}</p>
      ) : (
        <>
          <ul className="space-y-2">{a.alternatives.map((x) => <AltRow key={x.barcode} x={x} />)}</ul>
          <p className="mt-2 text-xs text-ink-faint">{a.message} {a.note}</p>
        </>
      )}
    </Section>
  );
}

function AltRow({ x }: { x: Alternative }) {
  return (
    <li className="flex gap-3 rounded-[3px] border border-rule bg-sheet p-3">
      {x.image_url ? <img src={x.image_url} alt="" className="h-14 w-14 shrink-0 rounded-[2px] border border-rule object-contain" />
        : <span className="h-14 w-14 shrink-0 rounded-[2px] border border-dashed border-rule" />}
      <div className="min-w-0 text-sm">
        <p className="font-medium">{x.name}</p>
        <p className="text-ink-faint">{x.brand} · <Mono>{x.barcode}</Mono></p>
        <p className="mt-1 text-xs text-ink-soft">{x.reasons.join(" · ")}</p>
      </div>
      {NUTRI_BG[x.nutriscore_grade] && (
        <span className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-[2px] font-mono text-sm text-white" style={{ background: NUTRI_BG[x.nutriscore_grade] }}>{x.nutriscore_grade.toUpperCase()}</span>
      )}
    </li>
  );
}

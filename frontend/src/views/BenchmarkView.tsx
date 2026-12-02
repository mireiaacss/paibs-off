import { useEffect, useMemo, useState } from "react";
import { api, ApiError, type EvalAgg, type EvalCase, type EvalResults } from "../lib/api";
import { allergenName } from "../lib/labels";
import { Mono, Section, Spinner } from "../components/ui";

const AI = "#1F6E9C";
const BASE = "#B4823A";
const pct = (v: number) => `${(v * 100).toFixed(v === 1 || v === 0 ? 0 : 1)}%`;
const STEPS = ["Photo Quality", "OCR", "Ingredient Parser", "OFF Mismatch"];

export function BenchmarkView() {
  const [data, setData] = useState<EvalResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<false | "text" | "ocr">(false);

  useEffect(() => { api.evalLatest().then(setData).catch((e) => setError(e instanceof ApiError ? e.message : String(e))); }, []);

  const rerun = async (ocr: boolean) => {
    setRunning(ocr ? "ocr" : "text");
    try { setData(await api.evalRun(ocr)); setError(null); } catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
    finally { setRunning(false); }
  };

  if (error && !data) return <p role="alert" className="rounded-[3px] border-2 border-danger bg-danger-tint p-4">{error}</p>;
  if (!data) return <Spinner label="Loading benchmark results…" />;
  const s = data.summary;

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl">Benchmark</h1>
        <p className="text-ink-soft">40 labels, 20 in Spanish and 20 in English, across six difficulty groups. The full pipeline is compared with a 30-keyword scanner that only knows each allergen's everyday name.</p>
        <p className="font-mono text-xs text-ink-faint">Run {new Date(data.generated_at).toLocaleString()} · {data.runtime_s}s · {data.config.note}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button onClick={() => rerun(false)} disabled={!!running} className="rounded-[3px] bg-ink px-4 py-2 text-sm font-medium text-paper">
            {running === "text" ? "Running…" : "Re-run text benchmark"}</button>
          <button onClick={() => rerun(true)} disabled={!!running} className="rounded-[3px] border border-ink px-4 py-2 text-sm font-medium">
            {running === "ocr" ? "Running OCR path (≈30 s)…" : "Re-run with photo + OCR path"}</button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <Tile title="Pooled allergen recall" value={s.ai_text!.recall} target={data.targets.pooled_recall} dir="min"
          sub={`${s.ai_text!.caught} of ${s.ai_text!.expected} expected allergens found`} base={s.baseline_text!.recall} />
        <Tile title="False alarm rate" value={s.ai_text!.false_alarm_rate} target={data.targets.false_alarm_rate} dir="max"
          sub={`${s.ai_text!.false_alarms} wrong alerts out of ${s.ai_text!.alerts_raised} raised`} base={s.baseline_text!.false_alarm_rate} />
      </div>

      <Section title="Every path, side by side">
        <div className="overflow-x-auto rounded-[3px] border border-rule bg-sheet">
          <table className="w-full text-sm">
            <thead className="border-b border-rule text-left text-ink-faint">
              <tr><th className="px-3 py-2 font-normal">Path</th><th className="px-3 py-2 text-right font-normal">Recall</th><th className="px-3 py-2 text-right font-normal">False alarms</th>
                <th className="px-3 py-2 text-right font-normal">Right section</th><th className="px-3 py-2 text-right font-normal">Exact cases</th></tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {([["ai_text", "Pipeline, typed text", AI], ["baseline_text", "Keyword baseline, typed text", BASE],
                ["ai_ocr", "Pipeline, photo → OCR", AI], ["baseline_ocr", "Keyword baseline, photo → OCR", BASE],
                ["ai_ocr_hard_ungated", "Pipeline, poor photos, gate bypassed", AI]] as const)
                .filter(([k]) => s[k]).map(([k, label, c]) => <PathRow key={k} label={label} color={c} a={s[k]!} />)}
            </tbody>
          </table>
        </div>
        {!s.ai_ocr && <p className="mt-2 text-xs text-ink-faint">Photo path not run yet. It renders each label as a degraded photo, passes it through the quality gate and Tesseract, then the pipeline.</p>}
        {data.hard_photo_tier && (
          <p className="mt-3 rounded-[3px] border-l-4 border-ink bg-sheet px-3 py-2 text-sm">
            Poor photos (tilted, distant, soft focus, heavy compression): the quality gate asked for a retake on{" "}
            <Mono>{data.hard_photo_tier.gate_rejected}/{data.hard_photo_tier.n}</Mono>. Run through OCR anyway, {data.hard_photo_tier.cases_with_miss} lost
            allergens, mostly because whole lines went missing rather than being misread. The gate covered all {data.hard_photo_tier.misses_caught_by_gate_or_guard};
            the incomplete-read warning alone caught {data.hard_photo_tier.misses_flagged_incomplete}. That is why blurry photos are refused instead of read.
          </p>
        )}
        {data.config.ocr_results_from && <p className="mt-2 text-xs text-ink-faint">Photo-path rows are from the run on {new Date(data.config.ocr_results_from).toLocaleString()}.</p>}
      </Section>

      <Section title="Recall by group" aside={<Legend />}>
        <GroupBars data={data} metric="recall" />
      </Section>
      <Section title="False alarms by group" aside="count of wrong allergen alerts">
        <GroupBars data={data} metric="false_alarms" />
      </Section>

      <Section title="Failure log" aside="which pipeline step failed">
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map((st) => (
            <div key={st} className="rounded-[3px] border border-rule bg-sheet px-3 py-2">
              <p className="font-mono text-2xl">{data.failure_counts[st] ?? 0}</p>
              <p className="text-xs text-ink-soft">{st}</p>
            </div>
          ))}
        </div>
        {data.failures.length === 0 ? <p className="text-sm text-ink-soft">No failures in this run.</p> : (
          <ul className="divide-y divide-rule rounded-[3px] border border-rule bg-sheet text-sm">
            {data.failures.map((f, i) => (
              <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-x-3 px-3 py-2">
                <Mono className="font-medium">{f.case}</Mono>
                <div>
                  <p><span className="font-medium">{f.step}</span> · {f.type.replace("_", " ")}{f.allergen ? ` · ${f.allergen}` : ""} <span className="text-ink-faint">({f.path} path)</span></p>
                  <p className="text-xs text-ink-soft">{f.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-faint">OFF Mismatch entries are stale database records the cross-check is expected to catch: {data.off_crosscheck.correct} of {data.off_crosscheck.n} handled correctly.</p>
      </Section>

      <CaseTable cases={data.cases} />
      <p className="rounded-[3px] border border-rule bg-sheet p-3 text-sm text-ink-soft">{data.caveat}</p>
    </div>
  );
}

function Tile({ title, value, target, dir, sub, base }: { title: string; value: number; target: number; dir: "min" | "max"; sub: string; base: number }) {
  const met = dir === "min" ? value >= target : value <= target;
  return (
    <div className="rounded-[3px] border-2 border-ink bg-sheet p-4">
      <p className="text-sm text-ink-soft">{title}</p>
      <p className="font-display text-5xl leading-none tracking-tight">{pct(value)}</p>
      <p className="mt-2 text-sm">{sub}</p>
      <p className={`mt-2 text-sm font-medium ${met ? "text-clear" : "text-danger"}`}>{met ? "✓ Meets" : "✗ Misses"} the {dir === "min" ? "≥" : "≤"} {pct(target)} target</p>
      <p className="mt-1 text-xs text-ink-faint">Keyword baseline: <Mono>{pct(base)}</Mono></p>
    </div>
  );
}

function PathRow({ label, color, a }: { label: string; color: string; a: EvalAgg }) {
  return (
    <tr>
      <td className="px-3 py-2"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-[2px] align-middle" style={{ background: color }} />{label}</td>
      <td className="px-3 py-2 text-right font-mono">{pct(a.recall)}</td>
      <td className="px-3 py-2 text-right font-mono">{pct(a.false_alarm_rate)} <span className="text-ink-faint">({a.false_alarms})</span></td>
      <td className="px-3 py-2 text-right font-mono">{pct(a.section_accuracy)}</td>
      <td className="px-3 py-2 text-right font-mono">{pct(a.case_accuracy)}</td>
    </tr>
  );
}

function Legend() {
  return (
    <span className="flex gap-3">
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: AI }} />Pipeline</span>
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: BASE }} />Keyword baseline</span>
    </span>
  );
}

function GroupBars({ data, metric }: { data: EvalResults; metric: "recall" | "false_alarms" }) {
  const [hover, setHover] = useState<string | null>(null);
  const groups = Object.entries(data.by_group);
  const max = metric === "recall" ? 1 : Math.max(1, ...groups.flatMap(([, g]) => [g.ai.false_alarms, g.baseline.false_alarms]));
  const fmt = (g: EvalAgg) => metric === "recall" ? (g.expected ? pct(g.recall) : "n/a") : String(g.false_alarms);
  return (
    <div className="space-y-3" role="table" aria-label={metric === "recall" ? "Recall by group" : "False alarms by group"}>
      {groups.map(([k, g]) => (
        <div key={k} role="row" className="grid grid-cols-[minmax(7rem,11rem)_1fr] items-center gap-3">
          <div role="rowheader" className="text-sm"><Mono className="mr-1 text-ink-faint">{k}</Mono>{g.name}</div>
          <div className="relative space-y-[2px] border-l border-rule-strong py-1" role="cell">
            {([["Pipeline", g.ai, AI], ["Keyword baseline", g.baseline, BASE]] as const).map(([name, agg, c]) => {
              const val = metric === "recall" ? agg.recall : agg.false_alarms;
              const id = `${k}-${name}`;
              const empty = metric === "recall" && !agg.expected;
              return (
                <div key={name} className="relative flex h-[14px] items-center" onMouseEnter={() => setHover(id)} onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(id)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${name}: ${fmt(agg)}`}>
                  <div className="h-[10px] rounded-r-[4px]" style={{ width: empty ? 0 : `${Math.max(val / max * 100, val ? 1.5 : 0)}%`, background: c, minWidth: val && !empty ? 3 : 0 }} />
                  <span className="ml-1.5 font-mono text-[11px] text-ink-soft">{fmt(agg)}</span>
                  {hover === id && (
                    <div className="absolute left-0 top-4 z-10 rounded-[3px] border border-ink bg-sheet px-2 py-1 text-xs shadow-[2px_2px_0_#14281D]">
                      <p className="font-medium">{name} · group {k}</p>
                      <p>Recall {agg.expected ? pct(agg.recall) : "n/a (no allergens expected)"} · {agg.caught}/{agg.expected}</p>
                      <p>False alarms {agg.false_alarms} · exact cases {pct(agg.case_accuracy)}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function CaseTable({ cases }: { cases: EvalCase[] }) {
  const [group, setGroup] = useState("all");
  const [lang, setLang] = useState("all");
  const [onlyDiff, setOnlyDiff] = useState(false);
  const rows = useMemo(() => cases.filter((c) => (group === "all" || c.group === group) && (lang === "all" || c.lang === lang)
    && (!onlyDiff || !c.baseline_score.exact || !c.ai_score.exact)), [cases, group, lang, onlyDiff]);
  const list = (xs: string[]) => xs.length ? xs.map(allergenName).join(", ") : "none";
  return (
    <Section title="All 40 cases" aside={`${rows.length} shown`}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <select value={group} onChange={(e) => setGroup(e.target.value)} className="rounded-[3px] border border-rule-strong bg-sheet px-2 py-1.5" aria-label="Group">
          <option value="all">All groups</option>{"ABCDEF".split("").map((g) => <option key={g} value={g}>Group {g}</option>)}
        </select>
        <select value={lang} onChange={(e) => setLang(e.target.value)} className="rounded-[3px] border border-rule-strong bg-sheet px-2 py-1.5" aria-label="Language">
          <option value="all">Both languages</option><option value="es">Spanish</option><option value="en">English</option>
        </select>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} className="accent-[#14281D]" />Only cases with an error</label>
      </div>
      <ul className="space-y-2">
        {rows.map((c) => {
          const mark = (sc: EvalCase["ai_score"]) => sc.exact ? <span className="text-clear">✓ exact</span>
            : <span className="text-danger">✗ {[sc.missed.length && `missed ${list(sc.missed)}`, sc.false_alarms.length && `false alarm ${list(sc.false_alarms)}`].filter(Boolean).join("; ") || "wrong section"}</span>;
          return (
            <li key={c.id} className="rounded-[3px] border border-rule bg-sheet p-3 text-sm">
              <p className="flex justify-between gap-2"><Mono className="font-medium">{c.id} · {c.lang.toUpperCase()}</Mono>{c.off_check && <span className="text-xs text-ink-faint">OFF record: {c.off_check.fixture_kind}</span>}</p>
              <p className="mt-1 font-mono text-xs leading-relaxed text-ink-soft">{c.text}</p>
              <dl className="mt-2 grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-0.5 text-xs">
                <dt className="text-ink-faint">Expected</dt><dd>{list(c.expected_contains)}{c.expected_may_contain.length > 0 && <> · may contain {list(c.expected_may_contain)}</>}</dd>
                <dt className="text-ink-faint">Pipeline</dt><dd>{list(c.ai.contains)}{c.ai.may_contain.length > 0 && <> · may contain {list(c.ai.may_contain)}</>} · {mark(c.ai_score)}</dd>
                <dt className="text-ink-faint">Baseline</dt><dd>{list(c.baseline.contains)} · {mark(c.baseline_score)}</dd>
                {c.ai_ocr_score && <><dt className="text-ink-faint">Photo path</dt><dd>{mark(c.ai_ocr_score)}</dd></>}
              </dl>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

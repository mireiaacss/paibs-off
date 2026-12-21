import { useEffect, useMemo, useRef, useState } from "react";
import { go, back } from "../lib/router";
import { addToBasket, setOffHistory, togglePantry, useStore, type ScanRecord } from "../lib/store";
import { photos, runScan } from "../lib/scan";
import { canSpeak, speak, stopSpeaking, verdictFeedback } from "../lib/feedback";
import { TONE, allergenLower, allergenName, headline, speech, verdictLabel } from "../lib/verdict";
import { fmtDate, fmtList, fmtNum, t, useLang } from "../i18n";
import type { Key } from "../i18n/es";
import type { Additive, Alternative, Explain, Highlight, ScanResult, Trigger } from "../types";
import { AllergenIcon, Icon, type IconName } from "../components/Icons";
import { AllergenChip, Avatar, Btn, Empty, errorText, NovaBadge, NutriScore, ProductThumb, toast } from "../components/kit";
import { ArtHistory } from "../components/Art";
import { SafetyBar } from "../App";
import { api } from "../lib/api";
import { useAlerts } from "../lib/alerts";
import { AlertItem } from "../components/AlertItem";
import { AvatarStack, QuienCome, QuienPuede, useEaters } from "../components/Quien";
import { familyVerdicts, LEVEL, overall, whoCanEat, type WhoSort } from "../lib/family";

export function Resultado({ id, reveal }: { id?: string; reveal: boolean }) {
  useLang();
  const rec = useStore((s) => s.history.find((h) => h.id === id));
  if (!rec || !rec.result.verdict) {
    return (
      <div className="px-4 pt-10">
        <Empty art={<ArtHistory />} title={t("resultado.no_existe")} text={t("resultado.no_existe_texto")}
          action={<Btn onClick={() => go("inicio")}>{t("nav.inicio")}</Btn>} />
      </div>
    );
  }
  return <ResultScreen rec={rec} reveal={reveal} />;
}

function ResultScreen({ rec, reveal }: { rec: ScanRecord; reveal: boolean }) {
  const r = rec.result;
  const eaters = useEaters();
  const sensitivity = useStore((s) => s.settings.sensitivity);
  // one verdict per person eating today, computed on the device for anyone the server didn't check
  const people = useMemo(() => familyVerdicts(r, eaters, sensitivity), [r, eaters, sensitivity]);
  const v = { ...r.verdict!, members: eaters.length ? people : r.verdict!.members, overall: eaters.length ? overall(people) : r.verdict!.overall };
  const tone = TONE[v.overall];
  const h = headline(r, eaters.length ? people : undefined);
  const fired = useRef(false);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (reveal && !fired.current) { fired.current = true; verdictFeedback(v.overall); }
    if (useStoreVoice() && reveal) speak(speech(r, people));
    return () => { stopSpeaking(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mainAllergen = v.personal_triggers[0]?.allergen ?? v.members.flatMap((m) => [...m.contains, ...m.may_contain])[0];
  const bigSize = h.big.length > 16 ? "text-[50px]" : h.big.length > 10 ? "text-[62px]" : "text-[80px]";

  return (
    <div className={`min-h-dvh ${tone.bg}`}>
      <section className={`relative overflow-hidden ${tone.bg} ${tone.fg} ${reveal ? "flood" : ""}`} aria-live="assertive">
        <SafetyBar overlay fg={tone.fg} />
        <div className="relative z-10 px-5 pb-16 pt-4">
          <div className="flex items-center justify-between">
            <button onClick={() => back("inicio")} className="flex min-h-11 items-center gap-1 rounded-full bg-black/15 pl-2 pr-4 font-semibold">
              <Icon name="back" size={22} />{t("comun.volver")}
            </button>
            <div className="flex gap-2">
              {canSpeak() && (
                <button onClick={() => { if (speaking) { stopSpeaking(); setSpeaking(false); } else { speak(speech(r, people)); setSpeaking(true); } }}
                  aria-label={speaking ? t("resultado.parar_voz") : t("resultado.leer_voz")} aria-pressed={speaking}
                  className="grid h-11 w-11 place-items-center rounded-full bg-black/15"><Icon name="speaker" /></button>
              )}
              <button onClick={() => void share(r)} aria-label={t("comun.compartir")} className="grid h-11 w-11 place-items-center rounded-full bg-black/15"><Icon name="share" /></button>
            </div>
          </div>
          {mainAllergen && (
            <AllergenIcon allergen={mainAllergen} size={210} strokeWidth={1.3}
              className={`pointer-events-none absolute -right-10 top-16 opacity-20 ${reveal ? "draw" : ""}`} />
          )}
          <p className={`display mt-9 ${bigSize} ${reveal ? "rise" : ""}`}>{h.big}</p>
          <p className={`mt-3 max-w-[18ch] text-balance font-display text-[27px] font-bold leading-[1.08] tracking-tight ${reveal ? "rise-2" : ""}`}>{h.sub}</p>
          {v.members.length > 4 ? (
            <p className={`mt-6 flex items-center gap-3 ${reveal ? "rise-3" : ""}`}><AvatarStack people={[...v.members].sort((a, b) => LEVEL[b.verdict] - LEVEL[a.verdict]).map((m) => ({ id: m.profile_id, name: m.name, color: m.color }))} max={8} size={34} /></p>
          ) : <ul className={`mt-6 flex flex-wrap gap-2 ${reveal ? "rise-3" : ""}`}>
            {v.members.map((m) => (
              <li key={m.profile_id} className="flex items-center gap-2 rounded-full bg-black/15 py-1 pl-1 pr-3 text-[15px] font-semibold">
                <Avatar m={{ name: m.name, color: m.color }} size={30} inverse />{m.name}
                <span className="opacity-90">· {verdictLabel(m.verdict).toLocaleLowerCase()}</span>
              </li>
            ))}
          </ul>}
        </div>
      </section>

      <div className={`relative z-20 -mt-8 min-h-[50dvh] rounded-t-[30px] bg-bg px-4 pb-16 pt-3 text-ink ${reveal ? "settle" : ""}`}>
        <div aria-hidden className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-line" />
        <Detail rec={rec} />
      </div>
    </div>
  );
}

function Who({ rec }: { rec: ScanRecord }) {
  const eaters = useEaters();
  const sensitivity = useStore((s) => s.settings.sensitivity);
  const [sort, setSort] = useState<WhoSort>("status");
  const who = useMemo(() => whoCanEat(rec.result, eaters, sensitivity, sort), [rec.result, eaters, sensitivity, sort]);
  if (!eaters.length) return null;
  return (
    <div className="space-y-3">
      <QuienCome />
      <QuienPuede who={who} sort={sort} onSort={setSort} />
    </div>
  );
}

function useStoreVoice() {
  try { return JSON.parse(localStorage.getItem("ojo.state.v2") ?? "{}")?.settings?.voice === true; } catch { return false; }
}

async function share(r: ScanResult) {
  const h = headline(r);
  const name = (r.product?.found && r.product.product_name) || t("historial.texto_escrito");
  const text = t("compartir.texto", { producto: name, veredicto: h.big, detalle: h.sub });
  try {
    if (navigator.share) await navigator.share({ title: t("app.nombre"), text });
    else { await navigator.clipboard.writeText(text); toast(t("comun.copiado")); }
  } catch { /* user cancelled */ }
}

function Detail({ rec }: { rec: ScanRecord }) {
  const lang = useLang();
  const r = rec.result;
  const v = r.verdict!;
  const p = r.product?.found ? r.product : null;
  const inPantry = useStore((s) => !!p && s.pantry.includes(p.barcode));
  const inBasket = useStore((s) => s.basket.some((b) => b.recordId === rec.id));
  const report = r.report!;
  const explainFor = (tr: Trigger): Explain | null | undefined =>
    report.findings.flatMap((f) => f.evidence).find((e) => e.allergen === tr.allergen && e.span === tr.span)?.explain;
  const flagged = v.members.flatMap((m) => m.uncertain.map((u) => ({ ...u, member: m })));
  const photo = photos.get(rec.id);
  const recAlerts = useAlerts().alerts.filter((a) => a.recordId === rec.id);
  const memberColor = (id: string) => v.members.find((m) => m.profile_id === id)?.color ?? "#24122B";

  return (
    <div className="space-y-7">
      <Who rec={rec} />
      {recAlerts.length > 0 && <ul className="space-y-3">{recAlerts.map((a) => <AlertItem key={a.id} a={a} />)}</ul>}
      {p ? (
        <div>
          <div className="flex gap-3">
            <ProductThumb src={p.image_url} size={72} />
            <div className="min-w-0 flex-1">
              <h2 className="text-[22px] leading-tight">{p.product_name}</h2>
              <p className="truncate text-ink-soft">{[p.brands, p.quantity].filter(Boolean).join(" · ")}</p>
              <div className="mt-1.5 flex items-center gap-2">
                <NutriScore grade={p.nutriscore_grade} size="sm" /><NovaBadge group={r.nova?.group} size="sm" />
                <span className="font-mono text-xs text-ink-soft">{p.barcode}</span>
              </div>
            </div>
          </div>
          <Freshness rec={rec} />
        </div>
      ) : (
        <h2 className="text-[22px]">{rec.mode === "photo" ? t("historial.foto_etiqueta") : t("historial.texto_escrito")}</h2>
      )}

      <div className="grid grid-cols-4 gap-2">
        {p && <Action icon={inPantry ? "bookmarkFill" : "bookmark"} label={inPantry ? t("resultado.guardado") : t("resultado.guardar")}
          onClick={() => { togglePantry(p.barcode); toast(inPantry ? t("despensa.quitado") : t("despensa.anadido")); }} />}
        <Action icon="basket" label={inBasket ? t("resultado.en_cesta") : t("resultado.a_cesta")}
          onClick={() => { addToBasket(rec.id); toast(t("cesta.anadido"), "ok", { label: t("nav.cesta"), run: () => go("cesta") }); }} />
        <Action icon="compare" label={t("comparar.titulo")} onClick={() => go(`comparar/${rec.id}`)} />
        {!p && <Action icon="refresh" label={t("resultado.otra_vez")} onClick={() => go("escanear")} />}
        <Action icon="scan" label={t("resultado.otro")} onClick={() => go("escanear")} />
      </div>

      {(v.personal_triggers.length > 0 || flagged.length > 0) && (
        <section>
          <h3 className="mb-3 text-[22px]">{t("resultado.por_que")}</h3>
          <ul className="space-y-2.5">
            {v.personal_triggers.map((tr, i) => {
              const ex = explainFor(tr);
              return (
                <li key={i} className={`rounded-[18px] border-2 border-line border-l-[7px] bg-surface p-3.5 ${tr.section === "contains" ? "border-l-tomate" : "border-l-azafran"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-display text-lg font-extrabold leading-tight tracking-tight">«{tr.span}»</p>
                    <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold"><Avatar m={{ name: tr.profile_name, color: memberColor(tr.profile_id) }} size={22} />{tr.profile_name}</span>
                  </div>
                  <p className="mt-1">{ex ? ex[lang] : (tr.kind === "custom" ? t("resultado.tu_exclusion", { termino: tr.label }) : allergenName(tr.allergen!))}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                    {tr.allergen && <AllergenChip a={tr.allergen} size="sm" tone={tr.section === "contains" ? "contains" : "may"} />}
                    <span>{tr.section === "contains" ? t("resultado.en_ingredientes") : t("resultado.en_puede_contener")}</span>
                    {tr.uncertain && <span className="font-semibold text-tomate-deep dark:text-azafran">{t("resultado.lectura_dudosa")}</span>}
                  </p>
                </li>
              );
            })}
            {flagged.map((f, i) => (
              <li key={`f${i}`} className="rounded-[18px] border-2 border-line border-l-[7px] border-l-azafran bg-surface p-3.5">
                <p className="font-display text-lg font-extrabold leading-tight tracking-tight">{f.span ? `«${f.span}»` : t("resultado.texto_incompleto")}</p>
                <p className="mt-1">{t("resultado.podria_ocultar", { que: fmtList(f.allergens.filter((a) => f.member.allergens.includes(a)).map(allergenLower)) || t("resultado.alergenos"), quien: f.member.name })}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {photo && r.highlights && <PhotoEvidence photo={photo} highlights={r.highlights} />}
      <CheckOnPack r={r} />
      <CrossCheck r={r} />
      {report.language && !report.language.supported && (
        <p role="alert" className="rounded-[18px] border-2 border-tinta bg-azafran p-4 font-semibold text-tinta">{t("resultado.idioma_no")}</p>
      )}

      {p && rec.mode === "barcode" && (
        <button onClick={() => go(`escanear?modo=foto&codigo=${p.barcode}`)}
          className="card-hard press flex w-full items-center gap-3 p-4 text-left">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-azafran text-tinta"><Icon name="camera" /></span>
          <span><span className="block font-display text-lg font-extrabold tracking-tight">{t("resultado.cruzar_titulo")}</span>
            <span className="block text-sm text-ink-soft">{t("resultado.cruzar_texto")}</span></span>
        </button>
      )}

      {r.alternatives && <Alternatives a={r.alternatives} />}

      <div className="space-y-2.5">
        <Fold title={t("resultado.todos_alergenos")} count={report.findings.length}>
          {report.findings.length === 0 ? <p className="text-ink-soft">{t("resultado.ninguno_14")}</p> : (
            <div className="flex flex-wrap gap-2">
              {report.findings.map((f) => <AllergenChip key={f.allergen} a={f.allergen} tone={f.section === "contains" ? "contains" : "may"} />)}
            </div>
          )}
          {report.false_friends_ignored.length > 0 && <p className="mt-3 text-sm text-ink-soft">{t("resultado.falsos_amigos", { lista: fmtList(report.false_friends_ignored) })}</p>}
        </Fold>
        <Ingredients rec={rec} />
        {r.additives && r.additives.length > 0 && <Fold title={t("resultado.aditivos")} count={r.additives.length}><Additives list={r.additives} /></Fold>}
        <Fold title={t("resultado.nutricion")}><Nutrition r={r} /></Fold>
        <Fold title={t("resultado.como")}>
          <ul className="space-y-1 text-sm text-ink-soft">
            <li>{t(`resultado.fuente_${rec.mode}` as Key)}</li>
            {p && <li>{t(`fuente.${p.source}` as Key)}</li>}
            {r.timings?.total_ms != null && <li>{t("resultado.tiempo", { ms: fmtNum(r.timings.total_ms) })}</li>}
            <li>{t("resultado.metodo")}</li>
          </ul>
        </Fold>
      </div>
      <p className="text-center text-sm text-ink-soft">{t("seguridad.pie")}</p>
    </div>
  );
}

function Action({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="card-hard press flex min-h-[74px] flex-col items-center justify-center gap-1 px-1 text-center">
      <Icon name={icon} size={24} />
      <span className="text-[13px] font-bold leading-tight">{label}</span>
    </button>
  );
}

function Fold({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <details className="group rounded-[18px] border-2 border-line bg-surface">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 font-display text-lg font-extrabold tracking-tight">
        <span>{title}{count != null && <span className="ml-2 font-sans text-sm font-semibold text-ink-soft">{count}</span>}</span>
        <Icon name="next" size={20} className="transition-transform group-open:rotate-90" />
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

function Freshness({ rec }: { rec: ScanRecord }) {
  const f = rec.result.freshness;
  const p = rec.result.product!;
  const [hist, setHist] = useState<{ busy: boolean; text?: string }>({ busy: false, text: rec.offHistory?.message_es });
  if (!f) return null;
  const shown = f.reasons.filter((x) => x.severity !== "low");
  const load = async () => {
    setHist({ busy: true });
    try {
      const h = await api.history(p.barcode);
      setHist({ busy: false, text: h.message_es });
      if (h.status === "changed") setOffHistory(rec.id, h);
    }
    catch (e) { setHist({ busy: false, text: errorText(e) }); }
  };
  return (
    <div className={`mt-3 rounded-[16px] p-3 text-sm ${f.possibly_outdated ? "border-2 border-tinta bg-azafran text-tinta" : "bg-surface text-ink-soft"}`}>
      {f.possibly_outdated && <p className="font-display text-base font-extrabold">{t("frescura.puede_antigua")}</p>}
      {shown.map((x) => <p key={x.code}>{x.es}</p>)}
      <p className={f.possibly_outdated ? "mt-1" : ""}>
        {f.last_modified && t("frescura.editada", { fecha: fmtDate(Date.parse(f.last_modified), { day: "numeric", month: "long", year: "numeric" }) })}{" "}
        {f.history_available && !hist.text && (
          <button onClick={load} disabled={hist.busy} className="min-h-11 font-semibold underline decoration-2 underline-offset-4">
            {hist.busy ? t("frescura.leyendo") : t("frescura.ver_cambios")}</button>
        )}
      </p>
      {hist.text && <p className="mt-1 font-semibold">{hist.text}</p>}
    </div>
  );
}

const HL_TONE = { contains: "#D03A1B", may_contain: "#F4B223", info: "#5E4D66" } as const;
function PhotoEvidence({ photo, highlights }: { photo: Blob; highlights: Highlight[] }) {
  const url = useMemo(() => URL.createObjectURL(photo), [photo]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const [sel, setSel] = useState<string | null>(null);
  const chosen = highlights.find((h) => h.id === sel);
  return (
    <section>
      <h3 className="mb-1 text-[22px]">{t("foto.titulo")}</h3>
      <p className="mb-3 text-sm text-ink-soft">{t("foto.toca")}</p>
      <figure className="overflow-hidden rounded-[22px] border-[2.5px] border-tinta bg-tinta">
        <div className="relative">
          <img src={url} alt={t("foto.alt")} className="block h-auto w-full" />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
            {highlights.map((h) => h.polys.map((poly, i) => (
              <polygon key={`${h.id}-${i}`} points={poly.map(([x, y]) => `${x},${y}`).join(" ")} onClick={() => setSel(sel === h.id ? null : h.id)}
                style={{ fill: HL_TONE[h.tone], fillOpacity: sel === h.id ? 0.35 : 0.18, stroke: HL_TONE[h.tone], strokeWidth: sel === h.id ? 4 : 2.5,
                         opacity: sel && sel !== h.id ? 0.25 : 1, cursor: "pointer", strokeDasharray: h.tone === "info" ? "4 3" : undefined }}
                vectorEffect="non-scaling-stroke" />
            )))}
          </svg>
        </div>
      </figure>
      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
        {highlights.map((h) => (
          <button key={h.id} onClick={() => setSel(sel === h.id ? null : h.id)} aria-pressed={sel === h.id}
            className={`min-h-11 shrink-0 rounded-full border-2 px-3 text-sm font-semibold ${sel === h.id ? "border-tinta bg-tinta text-white dark:border-azafran" : "border-line bg-surface"}`}
            style={{ boxShadow: `inset 5px 0 0 ${HL_TONE[h.tone]}` }}>
            «{h.text.replace(/[,.;:]+$/, "")}»
          </button>
        ))}
      </div>
      {chosen && <p className="mt-2 rounded-2xl bg-surface p-3">{chosen.explain?.es ?? chosen.label}
        {(chosen.uncertain || chosen.approximate) && <span className="block text-sm font-semibold text-tomate-deep dark:text-azafran">{chosen.uncertain ? t("resultado.lectura_dudosa") : t("foto.aproximada")}</span>}</p>}
    </section>
  );
}

function CheckOnPack({ r }: { r: ScanResult }) {
  const hints = r.trace_hints ?? [];
  const items = r.category_prior?.items ?? [];
  if (!hints.length && !items.length) return null;
  return (
    <section>
      <h3 className="mb-1 text-[22px]">{t("pista.titulo")}</h3>
      <p className="mb-3 text-sm text-ink-soft">{t("pista.subtitulo")}</p>
      <ul className="space-y-2.5">
        {hints.map((h) => (
          <li key={h.allergen} className="flex gap-3 rounded-[18px] border-[2.5px] border-tinta bg-azafran p-3.5 text-tinta">
            <AllergenIcon allergen={h.allergen} size={28} className="mt-0.5 shrink-0" />
            <div><p className="font-display text-lg font-extrabold tracking-tight">{allergenName(h.allergen)}</p><p>{h.es}</p></div>
          </li>
        ))}
        {items.map((i) => (
          <li key={i.allergen} className="flex items-center gap-3 rounded-[18px] border-2 border-line bg-surface p-3.5">
            <span className="display w-16 shrink-0 text-center text-[34px]">{fmtNum(i.may_pct)}<span className="text-lg">%</span></span>
            <p className="text-[15px] leading-snug">{i.es}</p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-soft">{hints.length > 0 && t("pista.modelo")} {t("pista.no_cambia")}</p>
    </section>
  );
}

function CrossCheck({ r }: { r: ScanResult }) {
  const c = r.crosscheck;
  if (!c || c.status === "unavailable") return null;
  const bad = c.status === "disagree";
  return (
    <div role={c.status === "agree" ? undefined : "alert"} className={`rounded-[18px] border-[2.5px] border-tinta p-4 ${bad ? "bg-tomate text-white" : c.status === "agree" ? "bg-oliva text-white" : "bg-azafran text-tinta"}`}>
      <p className="font-display text-lg font-extrabold">{t(`cruce.${c.status}` as Key)}</p>
      {c.label_only.length > 0 && <p>{t("cruce.solo_etiqueta", { lista: fmtList(c.label_only.map(allergenLower)) })}</p>}
      {c.off_only.length > 0 && <p>{t("cruce.solo_ficha", { lista: fmtList(c.off_only.map(allergenLower)) })}</p>}
    </div>
  );
}

function Ingredients({ rec }: { rec: ScanRecord }) {
  const [text, setText] = useState(rec.result.ingredient_text ?? "");
  const [busy, setBusy] = useState(false);
  const recheck = async () => {
    setBusy(true);
    const out = await runScan({ text, barcode: rec.result.product?.found ? rec.result.product.barcode : undefined });
    setBusy(false);
    if (out.kind === "ok") go(`resultado/${out.record.id}?reveal=1`, { replace: true });
    else toast(out.kind === "error" ? errorText(out.error) : t("error.generico"), "danger");
  };
  return (
    <Fold title={t("resultado.ingredientes")}>
      <label htmlFor="ing-edit" className="text-sm text-ink-soft">{rec.mode === "photo" ? t("resultado.corrige_foto") : t("resultado.corrige")}</label>
      <textarea id="ing-edit" value={text} onChange={(e) => setText(e.target.value)} rows={5}
        className="mt-2 w-full rounded-2xl border-2 border-line bg-bg p-3 font-mono text-sm leading-relaxed" />
      {text !== (rec.result.ingredient_text ?? "") && <Btn onClick={recheck} disabled={busy} icon="refresh" className="mt-2 w-full">{t("resultado.comprobar_corregido")}</Btn>}
    </Fold>
  );
}

function Additives({ list }: { list: Additive[] }) {
  return (
    <ul className="divide-y-2 divide-line">
      {list.map((a) => (
        <li key={a.code} className="py-3">
          <p className="flex items-baseline gap-2"><span className="font-mono font-semibold">{a.code}</span><span className="font-semibold">{a.name_es}</span>
            {a.attention !== "info" && <span className={`ml-auto rounded-full px-2 py-0.5 text-xs font-bold ${a.attention === "attention" ? "bg-tomate text-white" : "bg-azafran text-tinta"}`}>{t(`aditivo.${a.attention}` as Key)}</span>}</p>
          <p className="mt-1 text-sm text-ink-soft">{a.explanation_es}</p>
        </li>
      ))}
    </ul>
  );
}

function Nutrition({ r }: { r: ScanResult }) {
  const p = r.product?.found ? r.product : null;
  const n = (p as { nutrition?: Record<string, number> } | null)?.nutrition ?? {};
  const rows: [string, string][] = [["energy_kcal", "kcal"], ["fat", "g"], ["saturated_fat", "g"], ["sugars", "g"], ["salt", "g"], ["fiber", "g"], ["proteins", "g"]];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        {r.nova?.group ? (
          <span className="flex items-center gap-2"><NovaBadge group={r.nova.group} />
            <span className="text-sm"><b>{t(`nova.${r.nova.group}` as Key)}</b><br /><span className="text-ink-soft">{r.nova.estimated ? t("nova.estimado") : t("nova.off")}</span></span></span>
        ) : <span className="text-sm text-ink-soft">{t("nova.sin_datos")}</span>}
        {p?.nutriscore_grade && <span className="flex items-center gap-2"><NutriScore grade={p.nutriscore_grade} /><span className="text-sm font-semibold">Nutri-Score</span></span>}
      </div>
      {Object.keys(n).length > 0 ? (
        <table className="mt-3 w-full text-sm">
          <caption className="pb-1 text-left text-ink-soft">{t("nutricion.por_100")}</caption>
          <tbody>{rows.filter(([k]) => n[k] != null).map(([k, u]) => (
            <tr key={k} className="border-t-2 border-line"><th scope="row" className="py-1.5 text-left font-normal">{t(`nutricion.${k}` as Key)}</th>
              <td className="py-1.5 text-right font-mono">{fmtNum(n[k], 1)} {u}</td></tr>))}</tbody>
        </table>
      ) : <p className="mt-3 text-sm text-ink-soft">{t("nutricion.sin_datos")}</p>}
    </div>
  );
}

function Alternatives({ a }: { a: NonNullable<ScanResult["alternatives"]> }) {
  if (a.status !== "ok" || !a.alternatives.length) return null;
  return (
    <section>
      <h3 className="mb-1 text-[22px]">{t("alternativas.titulo")}</h3>
      <p className="mb-3 text-sm text-ink-soft">{a.source === "local" ? t("alternativas.local") : t("alternativas.en_vivo")}</p>
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
        {a.alternatives.map((x) => <AltCard key={x.barcode} x={x} />)}
      </div>
      <p className="mt-1 text-xs text-ink-soft">{t("alternativas.nota")}</p>
    </section>
  );
}

function AltCard({ x }: { x: Alternative }) {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    const out = await runScan({ barcode: x.barcode });
    setBusy(false);
    if (out.kind === "ok") go(`resultado/${out.record.id}?reveal=1`);
    else toast(out.kind === "error" ? errorText(out.error) : t("error.generico"), "danger");
  };
  return (
    <button onClick={open} disabled={busy} className="card-hard press w-44 shrink-0 snap-start p-3 text-left">
      <ProductThumb src={x.image_url} size={64} />
      <p className="mt-2 line-clamp-2 font-semibold leading-tight">{x.name}</p>
      <p className="truncate text-sm text-ink-soft">{x.brand.split(",")[0]}</p>
      <div className="mt-2 flex items-center gap-1.5"><NutriScore grade={x.nutriscore_grade} size="sm" /><NovaBadge group={x.nova.group} size="sm" /></div>
      <p className="mt-2 text-xs font-semibold">{busy ? t("comun.cargando") : t("alternativas.comprobar")}</p>
    </button>
  );
}


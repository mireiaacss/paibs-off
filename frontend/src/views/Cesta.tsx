import { lazy, Suspense, useMemo, useState } from "react";
import { go } from "../lib/router";
import { addToBasket, getState, removeFromBasket, setState, useStore, type BasketItem, type ScanRecord } from "../lib/store";
import { runScan } from "../lib/scan";
import { haptic, verdictFeedback } from "../lib/feedback";
import { recordVerdict } from "../lib/family";
import { useEaters } from "../components/Quien";
import { memberLine, TONE, VERDICTS, verdictLabel } from "../lib/verdict";
import { fmtDate, t, tn } from "../i18n";
import type { Key } from "../i18n/es";
import type { MemberVerdict, Verdict } from "../types";
import { Icon } from "../components/Icons";
import { Avatar, Btn, Empty, errorText, PageHeader, ProductThumb, Skeleton, SwipeRow, toast, VerdictPill } from "../components/kit";
import { ArtBasket } from "../components/Art";

const BarcodeScanner = lazy(() => import("../components/BarcodeScanner").then((m) => ({ default: m.BarcodeScanner })));
const RISK: Record<Verdict, number> = { CONTAINS: 0, MAY_CONTAIN: 1, UNCERTAIN: 2, NO_DETECTED_TRIGGERS: 3 };

export default function Cesta() {
  const basket = useStore((s) => s.basket);
  const history = useStore((s) => s.history);
  const members = useEaters();
  const sensitivity = useStore((s) => s.settings.sensitivity);
  const [scanning, setScanning] = useState(false);
  const [pending, setPending] = useState<string[]>([]);
  const [riskFirst, setRiskFirst] = useState(false);

  // per-person verdicts for whoever is eating today (same as the result screen)
  const items = useMemo(() => {
    const list = basket.map((b) => ({ b, r: history.find((h) => h.id === b.recordId) }))
      .filter((x): x is { b: BasketItem; r: ScanRecord } => !!x.r?.result.verdict)
      .map((x) => ({ ...x, v: recordVerdict(x.r.result, members, sensitivity) }));
    return riskFirst ? [...list].sort((a, b) => RISK[a.v.overall] - RISK[b.v.overall]) : list;
  }, [basket, history, riskFirst, members, sensitivity]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(VERDICTS.map((v) => [v, 0])) as Record<Verdict, number>;
    items.forEach(({ v }) => c[v.overall]++);
    return c;
  }, [items]);

  const onCode = async (code: string) => {
    const s = getState();
    const already = s.basket.some((b) => s.history.find((h) => h.id === b.recordId)?.result.product?.barcode === code);
    if (already) { haptic("tap"); toast(t("cesta.ya_esta"), "warn"); return; }
    if (pending.includes(code)) return;
    setPending((p) => [code, ...p]);
    const out = await runScan({ barcode: code });
    setPending((p) => p.filter((c) => c !== code));
    if (out.kind === "ok") {
      addToBasket(out.record.id);
      const v = recordVerdict(out.record.result, members, sensitivity).overall;
      verdictFeedback(v);
      const name = out.record.result.product?.product_name || code;
      toast(`${name}: ${verdictLabel(v)}`, v === "CONTAINS" ? "danger" : v === "NO_DETECTED_TRIGGERS" ? "ok" : "warn",
        { label: t("cesta.ver"), run: () => go(`resultado/${out.record.id}`) });
    } else {
      toast(out.kind === "error" ? errorText(out.error) : t("error.generico"), "danger");
    }
  };

  const share = async () => {
    const lines = items.map(({ r, v }) => {
      const who = v.members.filter((m) => m.verdict !== "NO_DETECTED_TRIGGERS").map((m) => `${m.name}: ${memberLine(m).toLocaleLowerCase()}`);
      return `• ${r.result.product?.product_name ?? "?"} — ${verdictLabel(v.overall)}${who.length ? ` (${who.join("; ")})` : ""}`;
    });
    const text = [t("cesta.compartir_titulo", { fecha: fmtDate(Date.now(), { day: "numeric", month: "long" }) }), ...lines, "", t("voz.revisa")].join("\n");
    try {
      if (navigator.share) { await navigator.share({ title: t("cesta.titulo"), text }); return; }
    } catch { return; /* cancelled */ }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  const clear = () => {
    const prev = getState().basket;
    setState((s) => ({ ...s, basket: [] }));
    toast(t("cesta.vaciada"), "ok", { label: t("comun.deshacer"), run: () => setState((s) => ({ ...s, basket: prev })) });
  };

  return (
    <div>
      <PageHeader title={t("cesta.titulo")} sub={items.length ? tn("cesta.resumen", items.length) : t("cesta.subtitulo")} />

      {items.length > 0 && (
        <div className="mt-4 grid grid-cols-4 gap-2" role="list" aria-label={t("cesta.resumen_aria")}>
          {VERDICTS.map((v) => (
            <div key={v} role="listitem" className={`rounded-[18px] p-2.5 ${counts[v] ? `${TONE[v].bg} ${TONE[v].fg}` : "border-2 border-line text-ink-soft"}`}>
              <p className="display text-[34px]">{counts[v]}</p>
              <p className="mt-1 text-[12.5px] font-bold leading-tight">{t(`veredicto.corto.${v}` as Key)}</p>
            </div>
          ))}
        </div>
      )}
      {items.length > 0 && members.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {members.map((m) => {
            const hits = items.filter(({ v }) => v.members.find((x) => x.profile_id === m.id)?.verdict === "CONTAINS").length;
            const check = items.filter(({ v }) => ["MAY_CONTAIN", "UNCERTAIN"].includes(v.members.find((x) => x.profile_id === m.id)?.verdict ?? "")).length;
            return (
              <li key={m.id} className="flex items-center gap-2 text-[15px]">
                <Avatar m={m} size={26} />
                <span><b>{m.name}:</b> {hits || check ? t("cesta.por_persona", { contiene: hits, revisar: check }) : t("cesta.nada_persona")}</span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-5">
        {scanning ? (
          <div className="space-y-2">
            <Suspense fallback={<Skeleton className="aspect-[4/3] w-full !rounded-[28px]" />}>
              <BarcodeScanner continuous onDetected={(c) => void onCode(c)} className="aspect-[4/3]" />
            </Suspense>
            <Btn kind="ghost" icon="close" className="w-full" onClick={() => setScanning(false)}>{t("cesta.parar")}</Btn>
          </div>
        ) : (
          <button onClick={() => setScanning(true)}
            className="press flex w-full items-center gap-4 rounded-[24px] border-[2.5px] border-tinta bg-tomate p-4 text-left text-white shadow-[4px_4px_0_#24122B]">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20"><Icon name="scan" size={30} /></span>
            <span><span className="block font-display text-[22px] font-extrabold leading-tight tracking-tight">{t("cesta.empezar")}</span>
              <span className="block text-[15px] text-white/90">{t("cesta.empezar_texto")}</span></span>
          </button>
        )}
      </div>

      {pending.length > 0 && (
        <ul className="mt-4 space-y-2" aria-live="polite">
          {pending.map((c) => (
            <li key={c} className="flex items-center gap-3 rounded-[18px] border-2 border-line bg-surface p-2">
              <Skeleton className="h-[52px] w-[52px]" />
              <span className="flex-1"><span className="block font-semibold">{t("escanear.buscando")}</span><span className="font-mono text-sm text-ink-soft">{c}</span></span>
            </li>
          ))}
        </ul>
      )}

      {items.length === 0 && pending.length === 0 ? (
        <Empty art={<ArtBasket />} title={t("cesta.vacia_titulo")} text={t("cesta.vacia_texto")} />
      ) : items.length > 0 && (
        <>
          <div className="mb-2 mt-6 flex items-center justify-between">
            <h2 className="text-xl">{t("cesta.productos")}</h2>
            <button onClick={() => setRiskFirst(!riskFirst)} aria-pressed={riskFirst} className="flex min-h-11 items-center gap-1.5 text-sm font-semibold">
              <Icon name="filter" size={18} />{riskFirst ? t("cesta.orden_riesgo") : t("cesta.orden_reciente")}
            </button>
          </div>
          <ul className="space-y-2">
            {items.map(({ r, v }) => <Item key={r.id} r={r} v={v} />)}
          </ul>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Btn icon="share" onClick={share}>{t("cesta.compartir")}</Btn>
            <Btn kind="ghost" icon="trash" onClick={clear}>{t("cesta.vaciar")}</Btn>
          </div>
        </>
      )}
    </div>
  );
}

function Item({ r, v }: { r: ScanRecord; v: { members: MemberVerdict[]; overall: Verdict } }) {
  const p = r.result.product?.found ? r.result.product : null;
  const big = v.members.length > 4;
  const shown = big ? v.members.filter((m) => m.verdict !== "NO_DETECTED_TRIGGERS") : v.members;
  const clear = v.members.length - v.members.filter((m) => m.verdict !== "NO_DETECTED_TRIGGERS").length;
  const name = p?.product_name ?? t("historial.texto_escrito");
  return (
    <li>
      <SwipeRow label={t("cesta.quitar_corto")} onSwipe={() => { removeFromBasket(r.id); toast(t("cesta.quitado"), "ok", { label: t("comun.deshacer"), run: () => addToBasket(r.id) }); }}>
        <div className="flex items-start gap-2 rounded-[18px] border-2 border-line bg-surface p-2">
          <button onClick={() => go(`resultado/${r.id}`)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
            <ProductThumb src={p?.image_url} size={56} />
            <span className="min-w-0 flex-1">
              <span className="flex items-start justify-between gap-2">
                <span className="truncate font-semibold">{name}</span>
              </span>
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                {shown.map((m) => (
                  <span key={m.profile_id} className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-[13px] font-bold ${TONE[m.verdict].bg} ${TONE[m.verdict].fg}`}>
                    <Avatar m={m} size={20} inverse />{m.name} · {t(`veredicto.corto.${m.verdict}` as Key)}
                  </span>
                ))}
                {big && clear > 0 && <span className="inline-flex items-center rounded-full bg-oliva px-2 py-0.5 text-[13px] font-bold text-white">{t("quien.resumen", { n: clear, total: v.members.length })}</span>}
                {v.members.length === 0 && <VerdictPill v={v.overall} short />}
              </span>
            </span>
          </button>
          <button onClick={() => removeFromBasket(r.id)} aria-label={t("cesta.quitar", { producto: name })} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-soft">
            <Icon name="close" size={20} />
          </button>
        </div>
      </SwipeRow>
    </li>
  );
}

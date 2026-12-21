/**
 * Alerts shown on Inicio, Alertas and the result screen:
 *  - AESAN allergen alerts matched against the history and pantry (matching runs on the device);
 *  - changed product records (Open Food Facts edit history, or a re-scan that differs).
 * The feed is cached in localStorage so alerts still show offline.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { api } from "./api";
import { useStore, type ScanRecord, type State } from "./store";
import { matchAesan, recipeChanges, familyAlerts, type AesanMatch, type MatchRecord, type RecipeChange } from "./match";
import { allergenLower } from "./verdict";
import { fmtDate, fmtList, t, useLang } from "../i18n";
import type { AesanAlert, AesanFeed } from "../types";
// The committed snapshot, built into the app: the AESAN list is never empty, even on a first visit with no server.
import bundledSnapshot from "../../../data/aesan/alerts_snapshot.json";

export const BUNDLED: AesanFeed = { ...(bundledSnapshot as unknown as AesanFeed), source: "bundled" };

export interface AppAlert {
  id: string; kind: "aesan" | "recipe"; title: string; body: string; at: number; severity: "high" | "medium";
  recordId?: string; url?: string; snapshot?: boolean; who: { name: string; color: string }[];
}

const KEY = "ojo.aesan.v1";
let feed: AesanFeed | null = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } })();
let loading = false, failed = false, fetchedAt = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
let snap = { feed: feed ?? BUNDLED, loading, failed };

export function refreshFeed(force = false) {
  if (loading || (!force && Date.now() - fetchedAt < 30 * 60_000)) return;
  loading = true; snap = { feed: feed ?? BUNDLED, loading, failed }; emit();
  api.get<AesanFeed>("/api/alerts/aesan")
    .then((f) => { feed = f; failed = false; fetchedAt = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* quota */ } })
    .catch(() => { failed = true; })
    .finally(() => { loading = false; snap = { feed: feed ?? BUNDLED, loading, failed }; emit(); });
}
export const useFeed = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snap);

export const toMatchRecord = (r: ScanRecord): MatchRecord => ({
  id: r.id, at: r.at, barcode: r.result.product?.found ? r.result.product.barcode : null,
  name: r.result.product?.found ? r.result.product.product_name ?? "" : "", brands: r.result.product?.brands ?? "",
  findings: r.result.report?.findings ?? [], offHistory: r.offHistory, overall: r.result.verdict?.overall,
});

/** Records to check: the history plus anything saved in the pantry (the pantry stores barcodes of history items). */
const recordsOf = (s: State) => s.history.map(toMatchRecord);

const whatList = (keys: string[]) => fmtList(keys.map(allergenLower)) || t("resultado.alergenos");

function aesanAlert(m: AesanMatch, snapshot: boolean): AppAlert {
  const product = [m.productName, m.brand].filter(Boolean).join(" · ");
  const parts = [
    m.strength === "possible" ? t("alertas.aesan_posible_cuerpo", { producto: product }) : t("alertas.aesan_cuerpo", { producto: product }),
    m.lot ? t("alertas.lote", { lote: m.lot.length > 90 ? `${m.lot.slice(0, 90)}…` : m.lot }) : "",
    m.affected.length ? t("alertas.afecta", { quien: fmtList(m.affected.map((a) => a.name)) }) : "",
  ];
  return {
    id: m.key, kind: "aesan", at: m.alert.date ? Date.parse(m.alert.date) : 0, recordId: m.recordId, url: m.alert.url, snapshot,
    severity: m.affected.length ? "high" : "medium", who: m.affected,
    title: m.strength === "possible" ? t("alertas.aesan_posible_titulo", { que: whatList(m.allergens) }) : t("alertas.aesan_titulo", { que: whatList(m.allergens) }),
    body: parts.filter(Boolean).join(" "),
  };
}

function recipeAlert(c: RecipeChange): AppAlert {
  const change = c.added.length
    ? t(c.section === "contains" ? "alertas.receta_anade" : "alertas.receta_anade_trazas", { que: whatList(c.added) })
    : t("alertas.receta_quita", { que: whatList(c.removed) });
  const when = c.date ? t("alertas.receta_fecha", { fecha: fmtDate(Date.parse(c.date), { day: "numeric", month: "long" }) }) : "";
  return {
    id: c.key, kind: "recipe", at: c.date ? Date.parse(c.date) : 0, recordId: c.recordId, who: c.affected,
    severity: c.affected.length ? "high" : "medium",
    title: t("alertas.receta_titulo", { producto: c.productName || t("historial.texto_escrito") }),
    body: [change + when + ".", c.affected.length ? t("alertas.afecta", { quien: fmtList(c.affected.map((a) => a.name)) }) : "",
           t("alertas.receta_revisa")].filter(Boolean).join(" "),
  };
}

export function useAlerts(): { alerts: AppAlert[]; family: AesanAlert[]; feed: AesanFeed; loading: boolean; failed: boolean; matchedUrls: Set<string> } {
  const lang = useLang();
  const s = useStore((x) => x);
  const f = useFeed();
  useEffect(() => { refreshFeed(); }, []);
  return useMemo(() => {
    const members = s.members;
    const records = recordsOf(s);
    const matches = matchAesan(f.feed, records, members);
    const aesan = matches.map((m) => aesanAlert(m, f.feed?.source !== "live"));
    const recipe = recipeChanges(records, members).map(recipeAlert);
    const alerts = [...aesan, ...recipe]
      .filter((a) => !s.dismissedAlerts.includes(a.id))
      .sort((a, b) => (a.severity !== b.severity ? (a.severity === "high" ? -1 : 1) : a.kind !== b.kind ? (a.kind === "aesan" ? -1 : 1) : b.at - a.at));
    return { alerts, family: familyAlerts(f.feed, members), feed: f.feed ?? BUNDLED, loading: f.loading, failed: f.failed,
             matchedUrls: new Set(matches.map((m) => m.alert.url)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, f, lang]);
}

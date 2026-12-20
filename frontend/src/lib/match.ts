/**
 * Pure matching for alerts (no browser APIs, unit-tested):
 *  - AESAN allergen alerts against the products in the history and pantry;
 *  - changed records (Open Food Facts edit history, or two scans of the same barcode that differ).
 * Matching leans towards warning: a brand + product-name match is enough, but brand alone is not
 * (big brands have many products), and withdrawn alerts are ignored.
 */
import type { AesanAlert, AesanFeed, History, Verdict } from "../types";

export interface MatchRecord {
  id: string; at: number; barcode: string | null; name: string; brands: string;
  findings: { allergen: string; section: string }[]; offHistory?: History; overall?: Verdict;
}
export interface MemberLite { id: string; name: string; color: string; allergens: string[] }

export type Strength = "exact" | "likely" | "possible";
export interface AesanMatch {
  key: string; alert: AesanAlert; recordId: string; productName: string; brand: string; lot: string;
  strength: Strength; affected: MemberLite[]; allergens: string[];
}
export interface RecipeChange {
  key: string; recordId: string; productName: string; added: string[]; removed: string[];
  section: "contains" | "may_contain"; date: string | null; affected: MemberLite[]; source: "off_history" | "rescan";
  message?: string;
}

const STOP = new Set(["de", "del", "la", "el", "los", "las", "con", "sin", "y", "en", "al", "para", "sabor", "producto",
  "productos", "pack", "envase", "original", "clasico", "clasica", "estilo", "style", "the", "and", "with"]);

export const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
export const tokens = (s: string) =>
  [...new Set(norm(s).split(" ").filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+[a-z]*$/.test(w)))];

export function brandMatches(alertBrand: string, recordBrands: string): boolean {
  const a = norm(alertBrand), r = norm(recordBrands);
  if (a.length < 3 || r.length < 3) return false;
  const parts = r.split(/\s{2,}|,/).map((x) => x.trim());
  return r.includes(a) || parts.some((p) => p.length >= 3 && a.includes(p)) || norm(recordBrands.split(",")[0]) === a;
}

function nameScore(alertName: string, recordName: string) {
  const at = tokens(alertName), rt = new Set(tokens(recordName));
  const shared = at.filter((w) => rt.has(w)).length;
  return { shared, ratio: at.length ? shared / at.length : 0 };
}

/** One match per product (barcode or record), keeping the newest alert about it. Withdrawn alerts never match. */
export function matchAesan(feed: AesanFeed | null, records: MatchRecord[], members: MemberLite[]): AesanMatch[] {
  if (!feed) return [];
  const best = new Map<string, AesanMatch>();
  const rank: Record<Strength, number> = { exact: 3, likely: 2, possible: 1 };
  // newest scan of each product
  const latest = new Map<string, MatchRecord>();
  for (const r of [...records].sort((a, b) => b.at - a.at)) {
    const k = r.barcode ?? r.id;
    if (!latest.has(k) && (r.barcode || r.name)) latest.set(k, r);
  }
  for (const alert of feed.alerts) {
    if (alert.kind === "withdrawn") continue;
    for (const p of alert.products) {
      for (const r of latest.values()) {
        let strength: Strength | null = null;
        if (r.barcode && p.barcodes.includes(r.barcode)) strength = "exact";
        else {
          const { shared, ratio } = nameScore(p.name, r.name);
          if (p.brand && brandMatches(p.brand, r.brands) && shared >= 1 && (ratio >= 0.5 || shared >= 2)) strength = "likely";
          else if (!p.brand && shared >= 2 && ratio >= 0.6) strength = "possible";
        }
        if (!strength) continue;
        const key = `aesan-${alert.ref ?? alert.id}-${r.barcode ?? r.id}`;
        const prodKey = r.barcode ?? r.id;
        const m: AesanMatch = {
          key, alert, recordId: r.id, productName: r.name || p.name, brand: p.brand, lot: p.lot, strength,
          allergens: alert.allergens, affected: members.filter((mm) => mm.allergens.some((a) => alert.allergens.includes(a))),
        };
        const prev = best.get(prodKey);
        const newer = (prev?.alert.date ?? "") < (alert.date ?? "");
        if (!prev || rank[strength] > rank[prev.strength] || (rank[strength] === rank[prev.strength] && newer)) best.set(prodKey, m);
      }
    }
  }
  return [...best.values()].sort((a, b) => (b.alert.date ?? "").localeCompare(a.alert.date ?? ""));
}

/** Recent AESAN alerts about any of the family's allergens (shown even without a product match). */
export function familyAlerts(feed: AesanFeed | null, members: MemberLite[], limit = 8): AesanAlert[] {
  if (!feed) return [];
  const family = new Set(members.flatMap((m) => m.allergens));
  return feed.alerts.filter((a) => a.kind !== "withdrawn" && a.allergens.some((x) => family.has(x))).slice(0, limit);
}

const OFF_TAG: Record<string, string> = {
  "en:milk": "Milk", "en:eggs": "Eggs", "en:gluten": "Gluten", "en:nuts": "Nuts", "en:peanuts": "Peanuts",
  "en:soybeans": "Soy", "en:sesame-seeds": "Sesame", "en:mustard": "Mustard", "en:celery": "Celery",
  "en:sulphur-dioxide-and-sulphites": "Sulphites", "en:lupin": "Lupin", "en:crustaceans": "Crustaceans",
  "en:molluscs": "Molluscs", "en:fish": "Fish",
};
export const offTagToKey = (tag: string) => OFF_TAG[tag] ?? null;

/** Changed product records: OFF edit history, or a re-scan whose allergen findings differ from the scan before it. */
export function recipeChanges(records: MatchRecord[], members: MemberLite[]): RecipeChange[] {
  const out: RecipeChange[] = [];
  const affectedBy = (keys: string[]) => members.filter((m) => m.allergens.some((a) => keys.includes(a)));
  const seen = new Set<string>();
  for (const r of records) {
    const h = r.offHistory;
    if (!h || h.status !== "changed" || seen.has(r.barcode ?? r.id)) continue;
    seen.add(r.barcode ?? r.id);
    const addedC = (h.allergens_added ?? []).map(offTagToKey).filter((x): x is string => !!x);
    const addedM = (h.traces_added ?? []).map(offTagToKey).filter((x): x is string => !!x);
    const removed = [...(h.allergens_removed ?? []), ...(h.traces_removed ?? [])].map(offTagToKey).filter((x): x is string => !!x);
    out.push({ key: `recipe-off-${r.barcode}-${h.date ?? ""}`, recordId: r.id, productName: r.name, added: addedC.length ? addedC : addedM,
               removed, section: addedC.length ? "contains" : "may_contain", date: h.date ?? null,
               affected: affectedBy([...addedC, ...addedM]), source: "off_history", message: h.message_es });
  }
  // two scans of the same barcode: compare the newest with the one before it
  const byCode = new Map<string, MatchRecord[]>();
  for (const r of records) if (r.barcode) byCode.set(r.barcode, [...(byCode.get(r.barcode) ?? []), r]);
  for (const [code, list] of byCode) {
    if (list.length < 2) continue;
    const [now, before] = [...list].sort((a, b) => b.at - a.at);
    const set = (x: MatchRecord, s: string) => new Set(x.findings.filter((f) => f.section === s).map((f) => f.allergen));
    for (const section of ["contains", "may_contain"] as const) {
      const a = set(now, section), b = set(before, section);
      const added = [...a].filter((x) => !b.has(x)), removed = [...b].filter((x) => !a.has(x));
      if (!added.length && !removed.length) continue;
      out.push({ key: `recipe-scan-${code}-${now.id}-${section}`, recordId: now.id, productName: now.name, added, removed, section,
                 date: new Date(now.at).toISOString().slice(0, 10), affected: affectedBy(added), source: "rescan" });
    }
  }
  return out;
}

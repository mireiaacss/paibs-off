/**
 * Per-person verdicts on the device. The backend computes verdicts for the people who existed at
 * scan time; people added or edited later (or a whole new family) still need a verdict for every
 * saved product. This is a port of backend/app/matcher.py working from the stored report
 * (findings, review flags, sections), so a result is never "not checked" for someone.
 *
 * Rules (worst first), same as the matcher:
 *   CONTAINS              one of their allergens or "other things to avoid" is an ingredient
 *   MAY_CONTAIN           it appears only in a precautionary statement
 *   UNCERTAIN             an unclear word could hide it, no ingredient list, or unsupported language
 *   NO_DETECTED_TRIGGERS  nothing found for them (never presented as a guarantee)
 */
import type { MemberVerdict, ScanResult, Section, Verdict } from "../types";
import type { Member } from "./store";

export const LEVEL: Record<Verdict, number> = { CONTAINS: 3, MAY_CONTAIN: 2, UNCERTAIN: 1, NO_DETECTED_TRIGGERS: 0 };

export function normalize(s: string): string {
  return (s ?? "").replace(/œ/g, "oe").replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/_/g, " ").replace(/’/g, "'").replace(/\s+/g, " ").trim();
}
const words = (norm: string) => norm.match(/[a-z][a-z0-9-]*/g) ?? [];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 1 − optimal-string-alignment distance / max length (as resolver.edit_similarity, without OCR folding). */
export function editSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const la = a.length, lb = b.length;
  if (!la || !lb) return 0;
  const d = Array.from({ length: la + 1 }, (_, i) => Array.from({ length: lb + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return 1 - d[la][lb] / Math.max(la, lb);
}

function customHits(exclusions: string[], sections: { ingredients?: string; may_contain?: string[] } | undefined) {
  const hits: { term: string; section: Section }[] = [];
  if (!sections) return hits;
  for (const ex of exclusions) {
    const n = normalize(ex);
    if (!n) continue;
    for (const [section, text] of [["contains", sections.ingredients ?? ""], ["may_contain", (sections.may_contain ?? []).join(" ")]] as const) {
      const norm = normalize(text);
      const exact = new RegExp(`(?<![a-z])${escape(n)}(?:s|es)?(?![a-z])`).test(norm);
      const fuzzy = !exact && n.length >= 5 && !n.includes(" ") && words(norm).some((w) => editSimilarity(n, w) >= 0.85);
      if (exact || fuzzy) { hits.push({ term: ex, section }); break; }
    }
  }
  return hits;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

/** This person's verdict for this result: the server's when it was computed for the same allergens, else computed here. */
export function verdictFor(result: ScanResult, m: Member, sensitivity: "maximum" | "standard" = "maximum"): MemberVerdict {
  const server = result.verdict?.members.find((x) => x.profile_id === m.id);
  if (server && sameSet(server.allergens, m.allergens) && m.custom_exclusions.length === 0) return { ...server, name: m.name, color: m.color };

  const base = { profile_id: m.id, name: m.name, color: m.color, allergens: [...m.allergens].sort() };
  const report = result.report;
  if (!report) {
    return { ...base, verdict: "UNCERTAIN", contains: [], may_contain: [], custom_hits: [],
             uncertain: [{ span: "", allergens: [...m.allergens], message: "no_report" }] };
  }
  const mine = new Set(m.allergens);
  const contains = [...new Set(report.findings.filter((f) => mine.has(f.allergen) && f.section === "contains").map((f) => f.allergen))];
  const may = [...new Set(report.findings.filter((f) => mine.has(f.allergen) && f.section === "may_contain").map((f) => f.allergen))];
  const uncertain = report.review_flags.filter((f) => f.possible_allergens.some((a) => mine.has(a)))
    .map((f) => ({ span: f.span, allergens: f.possible_allergens.filter((a) => mine.has(a)).sort(), message: f.message }));
  const custom = customHits(m.custom_exclusions, report.sections);
  const noText = report.review_flags.some((f) => f.kind === "no_text");
  const badLang = report.review_flags.some((f) => f.kind === "language");
  let verdict: Verdict;
  if (contains.length || custom.some((c) => c.section === "contains")) verdict = "CONTAINS";
  else if (may.length || custom.length) verdict = "MAY_CONTAIN";
  else if (noText || badLang || (uncertain.length && sensitivity === "maximum")) verdict = "UNCERTAIN";
  else verdict = "NO_DETECTED_TRIGGERS";
  return { ...base, verdict, contains, may_contain: may, custom_hits: custom, uncertain };
}

export function familyVerdicts(result: ScanResult, members: Member[], sensitivity: "maximum" | "standard" = "maximum"): MemberVerdict[] {
  return members.map((m) => verdictFor(result, m, sensitivity));
}

/** The family's verdicts for one saved result, and the worst of them (the server's when nobody is set up). */
export function recordVerdict(result: ScanResult, members: Member[], sensitivity: "maximum" | "standard" = "maximum"): { members: MemberVerdict[]; overall: Verdict } {
  if (!members.length) return { members: result.verdict?.members ?? [], overall: result.verdict?.overall ?? "UNCERTAIN" };
  const vs = familyVerdicts(result, members, sensitivity);
  return { members: vs, overall: overall(vs) };
}

export function overall(vs: MemberVerdict[]): Verdict {
  return vs.reduce<Verdict>((w, v) => (LEVEL[v.verdict] > LEVEL[w] ? v.verdict : w), "NO_DETECTED_TRIGGERS");
}

// ---------- people: uniqueness ----------
export const personKey = (name: string) => normalize(name).replace(/[^a-z0-9 ]/g, "").trim();

/**
 * Merge people saved twice under the same name (older versions allowed it). Keeps the first one's id and
 * the union of allergens, exclusions and contacts, and the more serious severity: merging can only add warnings.
 */
const SEV = { intolerance: 0, allergy: 1, anaphylaxis: 2 } as const;
export function dedupeMembers(members: Member[]): { members: Member[]; merged: Record<string, string> } {
  const byKey = new Map<string, Member>();
  const merged: Record<string, string> = {};
  for (const m of members) {
    const k = personKey(m.name) || m.id;
    const first = byKey.get(k);
    if (!first) { byKey.set(k, { ...m }); continue; }
    merged[m.id] = first.id;
    const severity = { ...first.severity };
    for (const [a, s] of Object.entries(m.severity ?? {})) if (!severity[a] || SEV[s] > SEV[severity[a]]) severity[a] = s;
    const contacts = [...first.contacts];
    for (const c of m.contacts ?? []) if (!contacts.some((x) => x.phone === c.phone)) contacts.push(c);
    byKey.set(k, {
      ...first,
      allergens: [...new Set([...first.allergens, ...m.allergens])],
      custom_exclusions: [...new Set([...first.custom_exclusions, ...m.custom_exclusions])],
      severity, contacts, groups: [...new Set([...(first.groups ?? []), ...(m.groups ?? [])])],
      caregiver_notes: [first.caregiver_notes, m.caregiver_notes].filter((x) => x?.trim()).filter((x, i, a) => a.indexOf(x) === i).join("\n"),
      notes: [first.notes, m.notes].filter((x) => x?.trim()).filter((x, i, a) => a.indexOf(x) === i).join("\n"),
    });
  }
  return { members: [...byKey.values()], merged };
}

// ---------- who can eat it ----------
export type Bucket = "contains" | "check" | "clear";
export const bucketOf = (v: Verdict): Bucket => (v === "CONTAINS" ? "contains" : v === "NO_DETECTED_TRIGGERS" ? "clear" : "check");

export interface WhoRow { m: Member; v: MemberVerdict; bucket: Bucket }
export interface WhoCanEat { total: number; contains: WhoRow[]; check: WhoRow[]; clear: WhoRow[] }
export type WhoSort = "status" | "name" | "group";

const collator = () => new Intl.Collator("es", { sensitivity: "base" });

/** Splits the people eating into contains / check before / nothing detected, each sorted by name or group. */
export function whoCanEat(result: ScanResult, members: Member[], sensitivity: "maximum" | "standard" = "maximum", sort: WhoSort = "status"): WhoCanEat {
  const rows = members.map((m) => { const v = verdictFor(result, m, sensitivity); return { m, v, bucket: bucketOf(v.verdict) }; });
  const c = collator();
  const byName = (a: WhoRow, b: WhoRow) => c.compare(a.m.name, b.m.name);
  const byGroup = (a: WhoRow, b: WhoRow) => c.compare(a.m.groups?.[0] ?? "\uffff", b.m.groups?.[0] ?? "\uffff") || byName(a, b);
  // "status": most serious first inside each bucket (anaphylaxis before allergy), then name
  const sev = (r: WhoRow) => Math.max(0, ...[...r.v.contains, ...r.v.may_contain].map((a) => (r.m.severity?.[a] === "anaphylaxis" ? 2 : 1)));
  const byStatus = (a: WhoRow, b: WhoRow) => sev(b) - sev(a) || byName(a, b);
  const order = sort === "name" ? byName : sort === "group" ? byGroup : byStatus;
  const pick = (b: Bucket) => rows.filter((r) => r.bucket === b).sort(order);
  return { total: rows.length, contains: pick("contains"), check: pick("check"), clear: pick("clear") };
}

/** All group names used in the family, in first-seen order. */
export function groupsOf(members: Member[]): string[] {
  const seen: string[] = [];
  for (const m of members) for (const g of m.groups ?? []) if (g.trim() && !seen.some((x) => personKey(x) === personKey(g))) seen.push(g.trim());
  return seen;
}
export const inGroup = (m: Member, g: string) => (m.groups ?? []).some((x) => personKey(x) === personKey(g));

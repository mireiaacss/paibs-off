import { useSyncExternalStore } from "react";
import { es, type Key } from "./es";
import { en } from "./en";

export type Lang = "es" | "en";
export const LANGS: { id: Lang; name: string; locale: string }[] = [
  { id: "es", name: "Español", locale: "es-ES" },
  { id: "en", name: "English", locale: "en-GB" },
];
const DICTS: Record<Lang, Record<Key, string>> = { es, en };

const browser = typeof window !== "undefined";
const stored = browser ? (localStorage.getItem("ojo.lang") as Lang | null) : null;
let current: Lang = stored && stored in DICTS ? stored : "es";
const subs = new Set<() => void>();
if (browser) document.documentElement.lang = current;

export function setLang(l: Lang) {
  current = l;
  if (browser) { localStorage.setItem("ojo.lang", l); document.documentElement.lang = l; }
  subs.forEach((f) => f());
}
export const getLang = () => current;
export const locale = () => LANGS.find((x) => x.id === current)!.locale;

/** t("inicio.saludo", { nombre: "Elena" }) — {placeholders} are filled from vars. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? es[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(typeof v === "number" ? fmtNum(v) : v);
  return s;
}
/** Plural: looks up `${key}.one` / `${key}.other` and fills {n}. */
export function tn(key: string, n: number, vars?: Record<string, string | number>): string {
  const rule = new Intl.PluralRules(locale()).select(n) === "one" ? "one" : "other";
  return t(`${key}.${rule}` as Key, { n, ...vars });
}

export function useLang(): Lang {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => current);
}

export const fmtNum = (n: number, digits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(n);
export const fmtPct = (pct: number) => new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 0 }).format(pct / 100);
export const fmtDate = (ts: number, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Intl.DateTimeFormat(locale(), opts).format(ts);
export function fmtAgo(ts: number, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const s = Math.round((ts - now) / 1000);
  const a = Math.abs(s);
  if (a < 60) return rtf.format(0, "second");
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 86400 * 7) return rtf.format(Math.round(s / 86400), "day");
  return fmtDate(ts);
}
/** "leche, huevo y soja" */
export const fmtList = (items: string[]) => new Intl.ListFormat(locale(), { style: "long", type: "conjunction" }).format(items);

/**
 * Links that open on someone else's phone (QR codes, shares): `https://<app>/c/<kind>#d=<data>`.
 *   /c/p  caregiver profile (read-only, «Llamar al 112»)
 *   /c/t  restaurant card in a chosen language
 * The data is JSON → deflate (fflate) → base64url, and lives in the URL fragment (#…), which browsers
 * never send to the server: the app stays serverless for profiles and needs no login.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import type { Severity } from "./store";

export type LinkKind = "p" | "t";

const b64url = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const pack = (obj: unknown) => b64url(deflateSync(strToU8(JSON.stringify(obj)), { level: 9 }));
export function unpack<T>(s: string): T | null {
  try { return JSON.parse(strFromU8(inflateSync(fromB64url(s)))) as T; } catch { return null; }
}

/** Where shared links point: the deployed app (VITE_PUBLIC_URL at build time), else the address this page was opened from. */
export function publicBase(): string {
  const env = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim();
  return (env || location.origin).replace(/\/+$/, "");
}
/** True when links point at this computer or the home network, so they won't open elsewhere. */
export function baseIsLocal(base = publicBase()): boolean {
  const h = new URL(base).hostname;
  return h === "localhost" || h.endsWith(".local") || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h === "[::1]";
}

export const linkFor = (kind: LinkKind, data: unknown, base = publicBase()) => `${base}/c/${kind}#d=${pack(data)}`;
/** Same link, relative (for previews inside the app). */
export const pathFor = (kind: LinkKind, data: unknown) => `/c/${kind}#d=${pack(data)}`;

export function readSharedLocation(loc: Pick<Location, "pathname" | "hash"> = location): { kind: LinkKind; data: string } | null {
  const m = loc.pathname.match(/^\/c\/([pt])\/?$/);
  if (!m) return null;
  const d = new URLSearchParams(loc.hash.replace(/^#/, "")).get("d") ?? "";
  return { kind: m[1] as LinkKind, data: d };
}

// ---------- payloads ----------
export interface PersonLite {
  name: string; age?: number | null; allergens: string[]; severity: Record<string, Severity>; custom_exclusions: string[];
  caregiver_notes: string; contacts: { name: string; phone: string }[];
}
export interface CaregiverPayload {
  v: 1; n: string; age?: number | null; al: [string, Severity | ""][]; ex: string[]; notes: string; c: [string, string][]; d: number;
}
export interface CardPayload {
  v: 1; n: string; al: [string, Severity | ""][]; ex: string[]; l: string; c: [string, string][]; d: number;
  /** emergency number(s) chosen for the card's country, plus the family's own */
  em?: { country?: string; numbers: [string, string][] };
}

const contactsOf = (m: PersonLite) => m.contacts.filter((c) => c.phone.trim()).map((c) => [c.name, c.phone] as [string, string]);

export function caregiverPayload(m: PersonLite, now = Date.now()): CaregiverPayload {
  return { v: 1, n: m.name, age: m.age ?? null, al: m.allergens.map((a) => [a, m.severity[a] ?? ""]), ex: m.custom_exclusions,
           notes: m.caregiver_notes, c: contactsOf(m), d: now };
}
export function cardPayload(m: PersonLite, lang: string, em?: CardPayload["em"], now = Date.now()): CardPayload {
  return { v: 1, n: m.name, al: m.allergens.map((a) => [a, m.severity[a] ?? ""]), ex: m.custom_exclusions, l: lang,
           c: contactsOf(m), d: now, ...(em ? { em } : {}) };
}

const okList = (x: unknown) => (Array.isArray(x) ? x : []);
export function readCaregiver(data: string): CaregiverPayload | null {
  const p = unpack<CaregiverPayload>(data);
  if (!p || p.v !== 1 || typeof p.n !== "string" || !Array.isArray(p.al)) return null;
  return { ...p, ex: okList(p.ex), c: okList(p.c), notes: typeof p.notes === "string" ? p.notes : "" };
}
export function readCard(data: string): CardPayload | null {
  const p = unpack<CardPayload>(data);
  if (!p || p.v !== 1 || typeof p.n !== "string" || !Array.isArray(p.al)) return null;
  return { ...p, ex: okList(p.ex), c: okList(p.c), l: typeof p.l === "string" ? p.l : "es" };
}

/**
 * Local-first app state (the family, scans, pantry, basket, alerts, settings), persisted in
 * localStorage so the PWA works offline. Profiles are sent with each scan (profiles_json).
 */
import { useSyncExternalStore } from "react";
import type { History, ScanResult } from "../types";
import { dedupeMembers, personKey } from "./family";

export type Severity = "intolerance" | "allergy" | "anaphylaxis";
export interface Contact { name: string; phone: string }
export interface Member {
  id: string; name: string; role: "child" | "adult"; allergens: string[]; custom_exclusions: string[];
  notes: string; color: string; age?: number | null;
  severity: Record<string, Severity>; contacts: Contact[]; caregiver_notes: string;
  /** Tags such as «Casa», «Cumple de Lucía», «Clase 3ºB», to pick who's eating in one tap. */
  groups?: string[];
}
export interface ScanRecord {
  id: string; at: number; result: ScanResult; memberIds: string[]; mode: "barcode" | "photo" | "text";
  /** Open Food Facts edit-history check for this product, when the user (or the demo) ran it. */
  offHistory?: History;
}
export interface BasketItem { recordId: string; addedAt: number }
export interface Settings {
  theme: "system" | "light" | "dark"; lupa: boolean; sound: boolean; haptics: boolean; voice: boolean;
  reduceMotion: boolean; sensitivity: "maximum" | "standard"; userName: string; onboarded: boolean;
}
export interface State {
  v: 2; members: Member[]; activeIds: string[]; history: ScanRecord[]; pantry: string[]; basket: BasketItem[];
  dismissedAlerts: string[]; settings: Settings; demo: boolean; importedServerProfiles: boolean;
}

export const MEMBER_COLORS = ["#C2410C", "#1D6A96", "#6D28D9", "#0F766E", "#A21CAF", "#B45309", "#4D7C0F", "#BE123C"];
const KEY = "ojo.state.v2";
const HISTORY_CAP = 150;

const initial: State = {
  v: 2, members: [], activeIds: [], history: [], pantry: [], basket: [], dismissedAlerts: [],
  settings: { theme: "system", lupa: false, sound: true, haptics: true, voice: false, reduceMotion: false,
              sensitivity: "maximum", userName: "", onboarded: false },
  demo: false, importedServerProfiles: false,
};

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s.v === 2) return clean({ ...initial, ...s, settings: { ...initial.settings, ...s.settings } });
    }
  } catch { /* corrupted storage: start fresh */ }
  return initial;
}

/** Repairs saved state: people saved twice under the same name are merged (keeping every allergen). */
function clean(s: State): State {
  const { members, merged } = dedupeMembers(s.members ?? []);
  if (!Object.keys(merged).length) return s;
  const map = (id: string) => merged[id] ?? id;
  return { ...s, members, activeIds: [...new Set(s.activeIds.map(map))],
           history: s.history.map((h) => ({ ...h, memberIds: [...new Set(h.memberIds.map(map))] })) };
}

let state: State = load();
const subs = new Set<() => void>();
let repaired = false;
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch {   // quota: drop the oldest scans and try once more
    state = { ...state, history: state.history.slice(0, Math.floor(state.history.length / 2)) };
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* give up silently; state stays in memory */ }
  }
}
// write back any repair made while loading (merged duplicates), once
if (typeof localStorage !== "undefined" && !repaired) {
  repaired = true;
  try { const raw = localStorage.getItem(KEY); if (raw && JSON.parse(raw).members?.length !== state.members.length) persist(); } catch { /* ignore */ }
}
export function setState(fn: (s: State) => State) {
  state = fn(state);
  persist();
  subs.forEach((f) => f());
}
export const getState = () => state;
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => sel(state));
}
export function resetAll() { setState(() => initial); }

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- members ----------
export function newMember(partial: Partial<Member> = {}): Member {
  const used = new Set(state.members.map((m) => m.color));
  return { id: uid(), name: "", role: "child", allergens: [], custom_exclusions: [], notes: "",
           color: MEMBER_COLORS.find((c) => !used.has(c)) ?? MEMBER_COLORS[0], age: null, severity: {},
           contacts: [], caregiver_notes: "", ...partial };
}
/** Another person with the same name (accents and case ignored), or null. */
export function duplicateOf(m: Pick<Member, "id" | "name">): Member | null {
  const k = personKey(m.name);
  return (k && state.members.find((x) => x.id !== m.id && personKey(x.name) === k)) || null;
}
/** Saves a person. Refuses a second person with the same name: returns the existing one instead. */
export function saveMember(m: Member): { ok: true } | { ok: false; duplicate: Member } {
  const dup = duplicateOf(m);
  if (dup) return { ok: false, duplicate: dup };
  setState((s) => {
    const exists = s.members.some((x) => x.id === m.id);
    return { ...s, members: exists ? s.members.map((x) => (x.id === m.id ? m : x)) : [...s.members, m],
             activeIds: exists ? s.activeIds : [...s.activeIds, m.id] };
  });
  return { ok: true };
}
export function removeMember(id: string) {
  setState((s) => ({ ...s, members: s.members.filter((m) => m.id !== id), activeIds: s.activeIds.filter((x) => x !== id) }));
}
export function toggleActive(id: string) {
  setState((s) => ({ ...s, activeIds: s.activeIds.includes(id) ? s.activeIds.filter((x) => x !== id) : [...s.activeIds, id] }));
}
export const activeMembers = (s: State) => s.members.filter((m) => s.activeIds.includes(m.id));
/** «¿Quién come hoy?»: replace who's being checked (everyone, a group, or a hand-picked set). */
export function setEating(ids: string[]) { setState((s) => ({ ...s, activeIds: s.members.filter((m) => ids.includes(m.id)).map((m) => m.id) })); }
/** What the backend needs to know about a member (nothing else leaves the device). */
export const toProfile = (m: Member) => ({ id: m.id, name: m.name || "?", role: m.role, allergens: m.allergens,
                                            custom_exclusions: m.custom_exclusions, notes: "", color: m.color });

// ---------- scans ----------
const DROP: (keyof ScanResult)[] = ["label_report", "off_report"] as never;
export function trimResult(r: ScanResult): ScanResult {
  const out = { ...r } as ScanResult & Record<string, unknown>;
  for (const k of DROP) delete out[k as string];
  if (out.ocr) out.ocr = { ...out.ocr, text: "" };
  return out;
}
export function addScan(result: ScanResult, mode: ScanRecord["mode"], memberIds: string[]): ScanRecord {
  const rec: ScanRecord = { id: uid(), at: Date.now(), result: trimResult(result), memberIds, mode };
  setState((s) => ({ ...s, history: [rec, ...s.history].slice(0, HISTORY_CAP) }));
  return rec;
}
export function setOffHistory(id: string, h: History) {
  setState((s) => ({ ...s, history: s.history.map((r) => (r.id === id ? { ...r, offHistory: h } : r)) }));
}
export const findScan = (id: string) => state.history.find((h) => h.id === id);
export function removeScan(id: string) {
  setState((s) => ({ ...s, history: s.history.filter((h) => h.id !== id), basket: s.basket.filter((b) => b.recordId !== id) }));
}
/** Put a deleted scan back (undo). */
export function restoreScan(r: ScanRecord) {
  setState((s) => (s.history.some((h) => h.id === r.id) ? s : { ...s, history: [...s.history, r].sort((a, b) => b.at - a.at) }));
}
export const barcodeOf = (r: ScanRecord) => (r.result.product?.found ? r.result.product.barcode : null);

// ---------- pantry & basket ----------
export function togglePantry(barcode: string) {
  setState((s) => ({ ...s, pantry: s.pantry.includes(barcode) ? s.pantry.filter((b) => b !== barcode) : [barcode, ...s.pantry] }));
}
export function addToBasket(recordId: string) {
  setState((s) => (s.basket.some((b) => b.recordId === recordId) ? s
    : { ...s, basket: [{ recordId, addedAt: Date.now() }, ...s.basket] }));
}
export function removeFromBasket(recordId: string) { setState((s) => ({ ...s, basket: s.basket.filter((b) => b.recordId !== recordId) })); }
export function clearBasket() { setState((s) => ({ ...s, basket: [] })); }

export function setSettings(p: Partial<Settings>) { setState((s) => ({ ...s, settings: { ...s.settings, ...p } })); }
export function dismissAlert(id: string) { setState((s) => ({ ...s, dismissedAlerts: [...s.dismissedAlerts, id] })); }

/** Demo mode (?demo=1 or Ajustes): fills the app with real pipeline output for an invented family. */
import { api } from "./api";
import { setState, type Member, type ScanRecord } from "./store";
import type { History, ScanResult } from "../types";

interface DemoData {
  profiles: Member[];
  history: { id: string; minutes_ago: number; result: ScanResult; off_history?: History }[];
  extra_products: { id: string; minutes_ago: number; result: ScanResult }[];
  basket: string[]; pantry: string[];
}

export async function loadDemo() {
  const d = await api.get<DemoData>("/api/demo");
  const now = Date.now();
  const rec = (s: DemoData["history"][number], mode: ScanRecord["mode"] = "barcode"): ScanRecord =>
    ({ id: s.id, at: now - s.minutes_ago * 60_000, result: s.result, memberIds: d.profiles.map((p) => p.id), mode,
       ...(s.off_history ? { offHistory: s.off_history } : {}) });
  const history = d.history.map((s) => rec(s));
  const extra = d.extra_products.map((s, i) => ({ ...rec(s), at: now - (8 + i * 3) * 60_000 }));
  const barcodeOf = (id: string) => [...history, ...extra].find((h) => h.id === id)?.result.product?.barcode;
  setState((s) => ({
    ...s, demo: true,
    members: d.profiles.map((p) => ({ ...p, contacts: p.contacts ?? [], severity: p.severity ?? {}, caregiver_notes: p.caregiver_notes ?? "" })),
    activeIds: d.profiles.map((p) => p.id),
    history: [...extra, ...history].sort((a, b) => b.at - a.at),
    pantry: d.pantry.map(barcodeOf).filter((b): b is string => !!b),
    basket: d.basket.map((id, i) => ({ recordId: id, addedAt: now - i * 60_000 })),
    dismissedAlerts: [],
    settings: { ...s.settings, userName: "Elena", onboarded: true },
  }));
}

export function exitDemo() {
  setState((s) => ({ ...s, demo: false, members: [], activeIds: [], history: [], pantry: [], basket: [], dismissedAlerts: [],
                     settings: { ...s.settings, userName: "", onboarded: false } }));
}

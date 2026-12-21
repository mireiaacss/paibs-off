import { api, ApiError } from "./api";
import { activeMembers, addScan, getState, toProfile, type ScanRecord } from "./store";
import type { Quality, ScanResult } from "../types";

export type ScanOutcome =
  | { kind: "ok"; record: ScanRecord }
  | { kind: "retake"; quality: Quality }
  | { kind: "unreadable" }
  | { kind: "error"; error: unknown };

/** Run one scan for the active family members and store it in the history. */
export async function runScan(input: { barcode?: string; image?: Blob; text?: string }, opts: { liveAlternatives?: boolean } = {}): Promise<ScanOutcome> {
  const s = getState();
  const members = activeMembers(s);
  try {
    if (input.image) {
      const q = await api.quality(input.image);
      if (!q.ok) return { kind: "retake", quality: q };
    }
    const result: ScanResult = await api.scanWith({ ...input, profiles: members.map(toProfile), sensitivity: s.settings.sensitivity,
                                                     liveAlternatives: opts.liveAlternatives });
    if (result.status === "retake") return { kind: "retake", quality: result.quality! };
    if (result.status === "unreadable") return { kind: "unreadable" };
    const mode = input.image ? "photo" : input.text && !input.barcode ? "text" : "barcode";
    const record = addScan(result, mode, members.map((m) => m.id));
    if (input.image) photos.set(record.id, input.image);
    return { kind: "ok", record };
  } catch (error) {
    return { kind: "error", error };
  }
}

/** Check a stored scan again: barcode scans look the product up again, others re-read their ingredient text. */
export function rescan(rec: ScanRecord) {
  const p = rec.result.product?.found ? rec.result.product : null;
  if (rec.mode === "barcode" && p) return runScan({ barcode: p.barcode });
  return runScan({ text: rec.result.ingredient_text ?? "", barcode: p?.barcode });
}

/** Label photos stay in memory only (never stored), so photo highlights show for this session. */
export const photos = new Map<string, Blob>();

export const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0;

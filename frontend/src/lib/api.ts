import type { AllergenMeta, Health, History, Product, Profile, Quality, ScanResult } from "../types";

// Same-origin, relative paths: FastAPI serves this app and /api together (Vite proxies /api in dev).

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError(0, "Can't reach the scanner service. Check your connection.");
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch { /* not JSON */ }
    throw new ApiError(res.status, typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const json = (body: unknown, method = "POST"): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

export const api = {
  get: <T,>(path: string) => call<T>(path),
  post: <T,>(path: string, body: unknown) => call<T>(path, json(body)),
  scanWith: (opts: { barcode?: string; image?: Blob; text?: string; profiles: unknown[]; sensitivity: string; skipQualityGate?: boolean; liveAlternatives?: boolean }) => {
    const fd = new FormData();
    if (opts.barcode) fd.append("barcode", opts.barcode);
    if (opts.text) fd.append("text", opts.text);
    if (opts.image) fd.append("image", opts.image, "label.jpg");
    fd.append("profiles_json", JSON.stringify(opts.profiles));
    fd.append("sensitivity", opts.sensitivity);
    if (opts.skipQualityGate) fd.append("skip_quality_gate", "true");
    if (opts.liveAlternatives === false) fd.append("live_alternatives", "false");
    return call<ScanResult>("/api/scan", { method: "POST", body: fd });
  },
  health: () => call<Health>("/api/health"),
  allergens: () => call<AllergenMeta[]>("/api/allergens"),
  barcode: (code: string) => call<Product>(`/api/barcode/${encodeURIComponent(code)}`),
  history: (code: string) => call<History>(`/api/barcode/${encodeURIComponent(code)}/history`),
  quality: (image: Blob) => {
    const fd = new FormData();
    fd.append("image", image, "label.jpg");
    return call<Quality>("/api/photo/quality", { method: "POST", body: fd });
  },
  scan: (opts: { barcode?: string; image?: Blob; text?: string; profileIds: string[]; sensitivity: string; skipQualityGate?: boolean }) => {
    const fd = new FormData();
    if (opts.barcode) fd.append("barcode", opts.barcode);
    if (opts.text) fd.append("text", opts.text);
    if (opts.image) fd.append("image", opts.image, "label.jpg");
    fd.append("profile_ids", opts.profileIds.join(","));
    fd.append("sensitivity", opts.sensitivity);
    if (opts.skipQualityGate) fd.append("skip_quality_gate", "true");
    return call<ScanResult>("/api/scan", { method: "POST", body: fd });
  },
  profiles: {
    list: () => call<Profile[]>("/api/profiles"),
    create: (p: Omit<Profile, "id" | "created_at" | "updated_at">) => call<Profile>("/api/profiles", json(p)),
    update: (id: string, p: Omit<Profile, "id" | "created_at" | "updated_at">) => call<Profile>(`/api/profiles/${id}`, json(p, "PUT")),
    remove: (id: string) => call<void>(`/api/profiles/${id}`, { method: "DELETE" }),
    sync: (profiles: Profile[], deleted_ids: string[]) => call<Profile[]>("/api/profiles/sync", json({ profiles, deleted_ids })),
  },
  evalLatest: () => call<EvalResults>("/api/eval/latest"),
  evalRun: (ocr: boolean) => call<EvalResults>(`/api/eval/run?ocr_mode=${ocr}`, { method: "POST" }),
};

export interface EvalAgg {
  n_cases: number; expected: number; caught: number; false_alarms: number; alerts_raised: number;
  recall: number; false_alarm_rate: number; cases_with_false_alarm: number; section_accuracy: number; case_accuracy: number;
}
export interface EvalCase {
  id: string; group: string; lang: string; text: string; expected_contains: string[]; expected_may_contain: string[];
  ai: { contains: string[]; may_contain: string[]; flags: { kind: string; span: string; possible: string[] }[];
        evidence: { allergen: string; span: string; term: string; stage: string; confidence: number }[] };
  baseline: { contains: string[] };
  ai_score: { missed: string[]; false_alarms: string[]; exact: boolean };
  baseline_score: { missed: string[]; false_alarms: string[]; exact: boolean };
  ocr_text?: string; ai_ocr_score?: { missed: string[]; false_alarms: string[]; exact: boolean };
  off_check?: { fixture_kind: string; status: string; record_disagrees_with_truth: boolean; detected: boolean; message: string };
}
export interface EvalFailure { case: string; group: string; lang: string; type: string; allergen: string | null; step: string; path: string; detail: string }
export interface EvalResults {
  generated_at: string; runtime_s: number; caveat: string;
  config: { ocr_path: boolean; ocr_engine: string | null; note: string; ocr_results_from?: string };
  targets: { pooled_recall: number; false_alarm_rate: number };
  meets_targets: { recall: boolean; false_alarm_rate: boolean };
  summary: Record<"ai_text" | "baseline_text" | "ai_ocr" | "baseline_ocr" | "ai_ocr_hard_ungated", EvalAgg | undefined>;
  hard_photo_tier?: { n: number; gate_rejected: number; cases_with_miss: number; misses_caught_by_gate_or_guard: number; misses_flagged_incomplete: number; median_sharpness: number } | null;
  by_group: Record<string, { name: string; ai: EvalAgg; baseline: EvalAgg }>;
  by_language: Record<string, { ai: EvalAgg; baseline: EvalAgg }>;
  off_crosscheck: { n: number; correct: number };
  failure_counts: Record<string, number>;
  failures: EvalFailure[];
  cases: EvalCase[];
}

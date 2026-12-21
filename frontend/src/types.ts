export type Section = "contains" | "may_contain";
export type Verdict = "CONTAINS" | "MAY_CONTAIN" | "UNCERTAIN" | "NO_DETECTED_TRIGGERS";

export interface Profile {
  id: string;
  name: string;
  role: "child" | "adult";
  allergens: string[];
  custom_exclusions: string[];
  notes: string;
  color: string;
  created_at: string;
  updated_at: string;
}

export interface AllergenMeta { key: string; label_en: string; label_es: string; description: string; term_count: number }

export interface Explain { kind: string; uncertain: boolean; en: string; es: string; source: string }
export interface Evidence {
  allergen: string; section: Section; span: string; matched_term: string;
  stage: "lexicon" | "derivative" | "e_number" | "fuzzy" | "embedding" | "llm" | "off_tags";
  confidence: number; uncertain: boolean; note?: string | null; explain?: Explain | null;
}
export type Point = [number, number];
export interface Highlight {
  id: string; polys: Point[][]; text: string; kind: "allergen" | "additive" | "review";
  tone: "contains" | "may_contain" | "info"; allergen: string | null; section: Section | null; label: string;
  approximate: boolean; uncertain: boolean; explain?: Explain | null;
}
export interface Freshness {
  possibly_outdated: boolean; reasons: { code: string; severity: "high" | "medium" | "low"; en: string; es: string }[];
  last_modified: string | null; age_days: number | null; rev: number | null; history_available: boolean;
}
export interface History {
  status: string; message_en: string; message_es: string; requests?: number; date?: string | null;
  allergens_added?: string[]; allergens_removed?: string[]; traces_added?: string[]; traces_removed?: string[];
}
export interface AesanProduct { name: string; brand: string; lot: string; barcodes: string[] }
export interface AesanAlert {
  id: string; url: string; date: string | null; title: string; kind: "alert" | "update" | "withdrawn";
  allergens: string[]; products: AesanProduct[]; ref: string | null;
}
export interface AesanFeed { source: "live" | "snapshot" | "bundled"; fetched_at?: string; snapshot_of?: string; list_url: string; alerts: AesanAlert[] }
export interface PriorItem { allergen: string; may_pct: number; tone: "info"; en: string; es: string }
export interface CategoryPrior { category: string; name_en: string; name_es: string; n: number; items: PriorItem[]; source: string; note: string }
export interface TraceHint { allergen: string; score: number; tone: "amber"; precision_on_test: number | null; en: string; es: string }
export interface Finding { allergen: string; label: string; section: Section; confidence: number; uncertain: boolean; evidence: Evidence[] }
export interface ReviewFlag { kind: string; span: string; message: string; possible_allergens: string[]; confidence: number; section?: Section | null }
export interface StageTrace { name: string; status: "ran" | "skipped" | "error"; detail: string }
export interface Report {
  language: { code: string; name: string; confidence: number; supported: boolean; warning: string | null };
  sections: { ingredients: string; may_contain: string[]; triggers: string[] };
  findings: Finding[]; contains: string[]; may_contain: string[]; review_flags: ReviewFlag[];
  false_friends_ignored: string[]; stages: StageTrace[]; item_count: number;
}

export interface Product {
  found: boolean; source: "live" | "cache" | "snapshot" | "index" | "none"; error: string | null; warning?: string;
  barcode: string; product_name?: string; brands?: string; ingredients_text?: string; image_url?: string;
  nutriscore_grade?: string; nova_group?: number | null; categories_tags?: string[]; quantity?: string;
  nutrition?: Record<string, number>;
  barcode_validation: { valid: boolean; format: string | null; normalized: string; digits: string; error: string | null };
}

export interface Quality {
  ok: boolean; advice: string;
  metrics: { width: number; height: number; sharpness: number; contrast: number; brightness: number; glare_ratio: number };
  issues: { code: string; message: string }[];
}

export interface Trigger {
  profile_id: string; profile_name: string; kind: "allergen" | "custom"; allergen: string | null; label: string;
  section: Section; span: string; matched_term: string; stage: string; confidence: number; uncertain: boolean;
}
export interface MemberVerdict {
  profile_id: string; name: string; color: string; allergens: string[]; verdict: Verdict;
  contains: string[]; may_contain: string[]; custom_hits: { term: string; section: Section }[];
  uncertain: { span: string; allergens: string[]; message: string }[];
}
export interface Additive {
  code: string; known: boolean; name_en: string; name_es: string; functions: string[];
  efsa_evaluation_date?: string | null; efsa_evaluation_url?: string | null;
  allergen_link?: { allergen: string; relation: string; note_en: string } | null;
  attention: "attention" | "note" | "info"; explanation_en: string; explanation_es: string; matched: string;
}
export interface Alternative {
  barcode: string; name: string; brand: string; image_url: string; nutriscore_grade: string;
  nova: { group: number | null; estimated: boolean }; similarity: number; score: number; reasons: string[];
}
export interface CrossCheck {
  status: "agree" | "disagree" | "text_differs" | "unavailable"; message: string;
  label_only: string[]; off_only: string[]; section_changes: string[]; ingredient_similarity: number | null;
}

export interface ScanResult {
  status: "ok" | "retake" | "unreadable";
  input_mode?: "barcode" | "photo" | "text";
  product: Product | null; quality: Quality | null;
  ocr?: { text: string; engine: string | null; confidence: number | null; error: string | null } | null;
  ingredient_text?: string; label_text?: string; off_text?: string;
  report?: Report; crosscheck?: CrossCheck | null;
  verdict?: { overall: Verdict; headline: string; members: MemberVerdict[]; personal_triggers: Trigger[]; sensitivity: string };
  additives?: Additive[];
  nova?: { group: number | null; estimated: boolean; markers: string[]; method: string };
  alternatives?: { status: string; message?: string; note: string; alternatives: Alternative[]; categories: string[]; candidates: number; rejected: number; source?: string | null };
  highlights?: Highlight[]; freshness?: Freshness | null; category_prior?: CategoryPrior | null; trace_hints?: TraceHint[];
  timings?: Record<string, number>;
  safety_banner: string;
}

export interface Health {
  status: string; ocr_engines: string[]; llm: { provider: string; configured: boolean };
  dense_embeddings: boolean; offline_mode: boolean; additives_in_taxonomy: number;
}

import type { Verdict } from "../types";

export const ALLERGEN_LABELS: Record<string, { en: string; es: string }> = {
  Gluten: { en: "Gluten", es: "Gluten" }, Crustaceans: { en: "Crustaceans", es: "Crustáceos" },
  Eggs: { en: "Egg", es: "Huevo" }, Fish: { en: "Fish", es: "Pescado" }, Peanuts: { en: "Peanut", es: "Cacahuete" },
  Soy: { en: "Soy", es: "Soja" }, Milk: { en: "Milk", es: "Leche" }, Nuts: { en: "Tree nuts", es: "Frutos de cáscara" },
  Celery: { en: "Celery", es: "Apio" }, Mustard: { en: "Mustard", es: "Mostaza" }, Sesame: { en: "Sesame", es: "Sésamo" },
  Sulphites: { en: "Sulphites", es: "Sulfitos" }, Lupin: { en: "Lupin", es: "Altramuces" }, Molluscs: { en: "Molluscs", es: "Moluscos" },
};
export const EU14 = Object.keys(ALLERGEN_LABELS);
export const allergenName = (k: string) => ALLERGEN_LABELS[k]?.en ?? k;

/** Badge text and colours per verdict. The word for the clear state is deliberately not a guarantee. */
export const VERDICT: Record<Verdict, { badge: string; bg: string; fg: string; tint: string; rule: string }> = {
  CONTAINS: { badge: "CONTAINS", bg: "bg-danger", fg: "text-white", tint: "bg-danger-tint", rule: "border-danger" },
  MAY_CONTAIN: { badge: "MAY CONTAIN", bg: "bg-caution", fg: "text-ink", tint: "bg-caution-tint", rule: "border-caution" },
  UNCERTAIN: { badge: "UNCERTAIN", bg: "bg-caution", fg: "text-ink", tint: "bg-caution-tint", rule: "border-caution" },
  NO_DETECTED_TRIGGERS: { badge: "NO DETECTED TRIGGERS", bg: "bg-clear", fg: "text-white", tint: "bg-clear-tint", rule: "border-clear" },
};

export const STAGE_LABEL: Record<string, string> = {
  lexicon: "allergen name", derivative: "hidden derivative", e_number: "E-number", fuzzy: "OCR-tolerant match",
  embedding: "semantic match", llm: "LLM reasoner", off_tags: "Open Food Facts tag",
};

export const PROFILE_COLORS = ["#14281D", "#1F6E9C", "#7A3E6C", "#B4823A", "#4F6B2F"];

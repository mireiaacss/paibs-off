import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vitest";
import { es } from "./es";
import { en } from "./en";
import { fmtPct, setLang, t, tn } from "./index";

const SRC = join(__dirname, "..");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) && !/\.test\./.test(f) ? [p] : [];
});
/** Words that are the same in every language (brand and scale names). */
const ALLOWED = new Set(["Nutri-Score", "NOVA", "ojo", "Ojo", "AESAN", "Open Food Facts", "OFF", "QR", "PDF", "112", "WhatsApp"]);
const ATTRS = new Set(["aria-label", "placeholder", "title", "alt"]);
const hasWords = (s: string) => /\p{L}{2,}/u.test(s) && !ALLOWED.has(s.trim());

function walk(node: unknown, visit: (n: Record<string, unknown>) => void) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit)); return; }
  const n = node as Record<string, unknown>;
  if (typeof n.type === "string") visit(n);
  for (const k of Object.keys(n)) if (k !== "parent") walk(n[k], visit);
}

describe("i18n", () => {
  it("has no hard-coded user-visible text in components", () => {
    const offenders: string[] = [];
    for (const f of files(SRC)) {
      const src = readFileSync(f, "utf8");
      const { program } = parseSync(f, src);
      walk(program, (n) => {
        if (n.type === "JSXText" && hasWords(String(n.value))) offenders.push(`${f}: «${String(n.value).trim()}»`);
        if (n.type === "JSXAttribute") {
          const name = (n.name as { name?: string })?.name;
          const v = n.value as { type?: string; value?: unknown } | null;
          if (name && ATTRS.has(name) && v?.type === "Literal" && hasWords(String(v.value))) offenders.push(`${f}: ${name}="${v.value}"`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it("Spanish texts contain no English UI words (untranslated copies)", () => {
    const EN = /\b(Contains|May contain|Compare|Alerts?|Refresh|Not checked|Search|Settings|Loading|Share|Back|Cancel|Delete|Save|Edit|Scan(ned)?|History|Pantry|Basket|Family|Explore|Welcome|Try again|Something went wrong|could not|couldn't|No triggers|trigger|[Ii]ngredients?|Check the|Unknown|the|and|with|for|your|this|you)\b/;
    const bad = Object.entries(es).filter(([k, v]) => !k.startsWith("idioma.") && EN.test(v)).map(([k, v]) => `${k}: ${v}`);
    expect(bad).toEqual([]);
  });

  it("no hard-coded text in toasts or errors in .ts files either", () => {
    const ts = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? ts(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) && !/i18n/.test(p) ? [p] : [];
    });
    const bad = ts(SRC).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\b(toast|setError|alert)\(\s*["'`]([^"'`]*)["'`]/gu)].map((m) => m[2].replace(/\$\{[^}]*\}/g, "")).filter((x) => /\p{L}{3,}/u.test(x)).map((x) => `${f}: ${x}`));
    expect(bad).toEqual([]);
  });

  it("English has exactly the Spanish keys and no empty strings", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
    for (const [k, v] of [...Object.entries(es), ...Object.entries(en)]) expect(v.trim(), k).not.toBe("");
  });

  it("never calls a product safe", () => {
    for (const v of Object.values(es)) expect(v).not.toMatch(/\b(apto|apta|aptos|aptas)\b|\bes segur[oa]\b|\bsegur[oa] para\b/i);
    for (const v of Object.values(en)) expect(v).not.toMatch(/\bsafe\b/i);
    expect(es["veredicto.NO_DETECTED_TRIGGERS"]).toBe("Sin alérgenos detectados");
  });

  it("formats in es-ES by default", () => {
    setLang("es");
    expect(fmtPct(44)).toMatch(/^44\s?%$/);
    expect(tn("inicio.productos", 1)).toBe("1 producto revisado");
    expect(tn("inicio.productos", 1200)).toBe("1200 productos revisados".replace("1200", (1200).toLocaleString("es-ES")));
    expect(t("resultado.para", { que: "Contiene leche", quien: "Lucía" })).toBe("Contiene leche para Lucía");
  });
});

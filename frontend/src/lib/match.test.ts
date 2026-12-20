import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brandMatches, familyAlerts, matchAesan, recipeChanges, type MatchRecord, type MemberLite } from "./match";
import type { AesanFeed } from "../types";

const ROOT = join(__dirname, "..", "..", "..");
const feed = JSON.parse(readFileSync(join(ROOT, "data/aesan/alerts_snapshot.json"), "utf8")) as AesanFeed;
const demo = JSON.parse(readFileSync(join(ROOT, "data/demo/demo.json"), "utf8"));
const members: MemberLite[] = demo.profiles;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toRec = (s: any, i: number): MatchRecord => ({
  id: s.id, at: 1_000_000 - i, barcode: s.result.product?.barcode ?? null, name: s.result.product?.product_name ?? "",
  brands: s.result.product?.brands ?? "", findings: s.result.report.findings, offHistory: s.off_history,
});
const records = [...demo.history, ...demo.extra_products].map(toRec);

describe("AESAN matching (real snapshot, real demo scans)", () => {
  it("matches the La Lechera dessert in the demo history and names Lucía (tree nuts)", () => {
    const m = matchAesan(feed, records, members);
    const hit = m.find((x) => x.recordId === "demo-8435257023144");
    expect(hit).toBeDefined();
    expect(["exact", "likely"]).toContain(hit!.strength);
    expect(hit!.allergens).toContain("Nuts");
    expect(hit!.affected.map((a) => a.name)).toContain("Lucía");
  });

  it("does not match on brand alone or on unrelated products", () => {
    const fake: MatchRecord = { id: "x", at: 1, barcode: "1234567890128", name: "Leche condensada", brands: "La Lechera, Nestlé", findings: [] };
    expect(matchAesan(feed, [fake], members)).toEqual([]);
    expect(brandMatches("La Lechera", "La Lechera, Nestlé")).toBe(true);
    expect(brandMatches("Kania", "Hacendado")).toBe(false);
  });

  it("ignores withdrawn alerts", () => {
    const f: AesanFeed = { ...feed, alerts: [{ id: "w", url: "", date: "2026-01-01", title: "Retirada", kind: "withdrawn", allergens: ["Milk"], ref: null,
      products: [{ name: "Delicias de Galleta María", brand: "La Lechera", lot: "", barcodes: ["8435257023144"] }] }] };
    expect(matchAesan(f, records, members)).toEqual([]);
  });

  it("lists family-relevant alerts only", () => {
    const fa = familyAlerts(feed, members);
    const family = new Set(members.flatMap((m) => m.allergens));
    expect(fa.length).toBeGreaterThan(0);
    expect(fa.every((a) => a.allergens.some((x) => family.has(x)))).toBe(true);
  });
});

describe("changed records", () => {
  it("reports the Nutella edit-history change (egg added) for Mateo", () => {
    const c = recipeChanges(records, members).find((x) => x.recordId === "demo-80177173");
    expect(c?.added).toContain("Eggs");
    expect(c?.affected.map((a) => a.name)).toEqual(["Mateo"]);
  });

  it("reports a re-scan whose findings differ", () => {
    const base = { barcode: "8410000000001", name: "Galletas", brands: "X" };
    const recs: MatchRecord[] = [
      { ...base, id: "new", at: 2, findings: [{ allergen: "Gluten", section: "contains" }, { allergen: "Milk", section: "contains" }] },
      { ...base, id: "old", at: 1, findings: [{ allergen: "Gluten", section: "contains" }] },
    ];
    const c = recipeChanges(recs, members);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ recordId: "new", added: ["Milk"], section: "contains", source: "rescan" });
    expect(c[0].affected.map((a) => a.name)).toEqual(["Lucía"]);
  });
});

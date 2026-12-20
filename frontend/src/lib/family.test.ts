import { describe, expect, it } from "vitest";
import { dedupeMembers, editSimilarity, overall, personKey, verdictFor } from "./family";
import type { Member } from "./store";
import type { ScanResult } from "../types";

const person = (id: string, name: string, allergens: string[], extra: Partial<Member> = {}): Member => ({
  id, name, role: "child", allergens, custom_exclusions: [], notes: "", color: "#000", age: null, severity: {}, contacts: [],
  caregiver_notes: "", ...extra });

const finding = (allergen: string, section: "contains" | "may_contain") =>
  ({ allergen, label: allergen, section, confidence: 0.99, uncertain: false, evidence: [] });
const result = (over: Partial<ScanResult["report"]> = {}, verdictMembers: ScanResult["verdict"] = undefined): ScanResult => ({
  status: "ok", product: null, quality: null, safety_banner: "",
  report: { language: { code: "es", name: "Spanish", confidence: 1, supported: true, warning: null },
    sections: { ingredients: "harina de trigo, leche, kiwi", may_contain: ["puede contener trazas de frutos de cáscara"], triggers: [] },
    findings: [finding("Gluten", "contains"), finding("Milk", "contains"), finding("Nuts", "may_contain")],
    contains: ["Gluten", "Milk"], may_contain: ["Nuts"], review_flags: [], false_friends_ignored: [], stages: [], item_count: 3, ...over },
  verdict: verdictMembers,
});

describe("verdictFor (on-device port of matcher.py)", () => {
  it("gives every person a verdict, including people the server never saw", () => {
    const r = result();
    expect(verdictFor(r, person("a", "Lucía", ["Milk"])).verdict).toBe("CONTAINS");
    expect(verdictFor(r, person("b", "Mateo", ["Nuts"])).verdict).toBe("MAY_CONTAIN");
    expect(verdictFor(r, person("c", "Pablo", ["Eggs"])).verdict).toBe("NO_DETECTED_TRIGGERS");
  });
  it("other things to avoid count as contains", () => {
    expect(verdictFor(result(), person("d", "Ana", [], { custom_exclusions: ["kiwi"] })).verdict).toBe("CONTAINS");
  });
  it("unclear words and missing text become Revisar, never clear", () => {
    const flag = { kind: "ambiguous", span: "aromas", message: "", possible_allergens: ["Milk"], confidence: 0.5 };
    expect(verdictFor(result({ findings: [], review_flags: [flag] }), person("a", "L", ["Milk"])).verdict).toBe("UNCERTAIN");
    const noText = { kind: "no_text", span: "", message: "", possible_allergens: [], confidence: 0 };
    expect(verdictFor(result({ findings: [], review_flags: [noText] }), person("a", "L", ["Eggs"])).verdict).toBe("UNCERTAIN");
    const r = result(); delete r.report;
    expect(verdictFor(r, person("a", "L", ["Eggs"])).verdict).toBe("UNCERTAIN");
  });
  it("re-computes when the person's allergens changed after the scan", () => {
    const stale = { overall: "NO_DETECTED_TRIGGERS" as const, headline: "", personal_triggers: [], sensitivity: "maximum",
      members: [{ profile_id: "a", name: "L", color: "", allergens: ["Eggs"], verdict: "NO_DETECTED_TRIGGERS" as const, contains: [], may_contain: [], custom_hits: [], uncertain: [] }] };
    expect(verdictFor(result({}, stale), person("a", "L", ["Eggs", "Milk"])).verdict).toBe("CONTAINS");
  });
  it("overall is the worst", () => {
    const r = result();
    expect(overall([verdictFor(r, person("c", "P", ["Eggs"])), verdictFor(r, person("b", "M", ["Nuts"]))])).toBe("MAY_CONTAIN");
  });
  it("edit similarity", () => { expect(editSimilarity("kiwis", "kiwis")).toBe(1); expect(editSimilarity("almendra", "almedra")).toBeGreaterThan(0.85); });
});

describe("people are unique", () => {
  it("names are compared without case, accents or spaces", () => { expect(personKey("  LUCÍA ")).toBe(personKey("lucia")); });
  it("merging keeps every allergen and the more serious severity", () => {
    const { members, merged } = dedupeMembers([
      person("a", "Mireia", ["Milk"], { severity: { Milk: "allergy" } }),
      person("b", "mireia", ["Gluten", "Milk"], { severity: { Milk: "anaphylaxis" } }),
      person("c", "Pablo", []),
    ]);
    expect(members.map((m) => m.id)).toEqual(["a", "c"]);
    expect(members[0].allergens.sort()).toEqual(["Gluten", "Milk"]);
    expect(members[0].severity.Milk).toBe("anaphylaxis");
    expect(merged).toEqual({ b: "a" });
  });
});

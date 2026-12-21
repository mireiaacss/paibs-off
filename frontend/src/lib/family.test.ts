import { describe, expect, it } from "vitest";
import { dedupeMembers, editSimilarity, groupsOf, overall, personKey, recordVerdict, verdictFor, whoCanEat } from "./family";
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

describe("whoCanEat (¿Quién puede comerlo?)", () => {
  // 15 people: 2 with milk (contains), 1 with nuts (may contain → check), 12 with nothing found
  const fifteen = [
    person("1", "Lucía", ["Milk"], { severity: { Milk: "anaphylaxis" }, groups: ["Casa"] }),
    person("2", "Bruno", ["Milk"], { groups: ["Clase 3ºB"] }),
    person("3", "Mateo", ["Nuts"], { groups: ["Casa"] }),
    ...["Ana", "Carla", "Diego", "Elena", "Fran", "Gala", "Hugo", "Inés", "Jon", "Kira", "Leo", "Marta"]
      .map((n, i) => person(`c${i}`, n, i % 2 ? ["Eggs"] : [], { groups: i < 6 ? ["Clase 3ºB"] : ["Cumple de Lucía"] })),
  ];
  it("splits 15 people into contains / check / nothing detected, with every person in exactly one group", () => {
    const w = whoCanEat(result(), fifteen);
    expect(w.total).toBe(15);
    expect(w.contains.map((r) => r.m.name)).toEqual(["Lucía", "Bruno"]);   // anaphylaxis first
    expect(w.check.map((r) => r.m.name)).toEqual(["Mateo"]);
    expect(w.clear).toHaveLength(12);
    const ids = [...w.contains, ...w.check, ...w.clear].map((r) => r.m.id);
    expect(new Set(ids).size).toBe(15);
  });
  it("sorts by name or by group", () => {
    expect(whoCanEat(result(), fifteen, "maximum", "name").contains.map((r) => r.m.name)).toEqual(["Bruno", "Lucía"]);
    const byGroup = whoCanEat(result(), fifteen, "maximum", "group").clear.map((r) => r.m.groups![0]);
    expect(byGroup).toEqual([...byGroup].sort((a, b) => a.localeCompare(b, "es")));
  });
  it("lists groups once, ignoring case and accents", () => {
    expect(groupsOf([person("a", "A", [], { groups: ["Casa", "Clase 3ºB"] }), person("b", "B", [], { groups: ["casa"] })])).toEqual(["Casa", "Clase 3ºB"]);
  });
  it("record verdict for Cesta/Historial is the worst of the people eating", () => {
    expect(recordVerdict(result(), fifteen.slice(3)).overall).toBe("NO_DETECTED_TRIGGERS");
    expect(recordVerdict(result(), fifteen).overall).toBe("CONTAINS");
  });
  it("keeps working for 30 people", () => {
    const thirty = Array.from({ length: 30 }, (_, i) => person(`p${i}`, `P${i}`, i % 3 === 0 ? ["Gluten"] : []));
    const w = whoCanEat(result(), thirty);
    expect(w.contains).toHaveLength(10);
    expect(w.clear).toHaveLength(20);
  });
});

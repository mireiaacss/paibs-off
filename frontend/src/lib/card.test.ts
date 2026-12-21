import { describe, expect, it } from "vitest";
const ALLERGENS = ["Gluten", "Crustaceans", "Eggs", "Fish", "Peanuts", "Soy", "Milk", "Nuts", "Celery", "Mustard", "Sesame", "Sulphites", "Lupin", "Molluscs"];
import { CARD_ALLERGEN, CARD_LANGS, CARD_TEXT, LABEL_LANGS, LABEL_WORDS, cardPlainText, decodeCaregiver, encodeCaregiver, telHref } from "./card";

const lucia = { name: "Lucía", age: 7, allergens: ["Milk", "Nuts"], severity: { Nuts: "anaphylaxis" as const }, custom_exclusions: ["kiwi"],
  caregiver_notes: "Lleva un autoinyector en la mochila.", contacts: [{ name: "Elena", phone: "+34 600 11 22 33" }, { name: "", phone: "" }] };

describe("restaurant card", () => {
  it("has every allergen in every card language", () => {
    for (const a of ALLERGENS) for (const l of CARD_LANGS) expect(CARD_ALLERGEN[a]?.[l.id], `${a}/${l.id}`).toBeTruthy();
    for (const l of LABEL_LANGS) for (const a of ALLERGENS) expect(LABEL_WORDS[l][a]?.length, `${l}/${a}`).toBeGreaterThan(0);
  });
  it("never promises a safe dish, in any language", () => {
    const banned = /\b(safe|seguro|segura|apto|apta|sûr|sicuro|sicher|segur)\b/i;
    for (const l of CARD_LANGS) {
      const c = CARD_TEXT[l.id];
      expect([c.title, c.has("X"), c.ask, c.doubt, c.emergency, c.also].join(" ")).not.toMatch(banned);
      expect(cardPlainText(lucia, l.id)).toContain("112");
    }
  });
  it("marks anaphylaxis in the card text", () => {
    const fr = cardPlainText(lucia, "fr");
    expect(fr).toContain("Fruits à coque (amande, noisette, noix, cajou, pistache) (réaction grave (anaphylaxie))");
    expect(fr).toContain("kiwi");
  });
});

describe("caregiver link", () => {
  it("round-trips accents and drops empty contacts", () => {
    const s = encodeCaregiver(lucia, 1766232000000);
    expect(s).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    const p = decodeCaregiver(s)!;
    expect(p.n).toBe("Lucía");
    expect(p.al).toEqual([["Milk", ""], ["Nuts", "anaphylaxis"]]);
    expect(p.c).toEqual([["Elena", "+34 600 11 22 33"]]);
    expect(p.notes).toContain("autoinyector");
  });
  it("rejects broken links", () => {
    expect(decodeCaregiver("v1.%%%")).toBeNull();
    expect(decodeCaregiver("abc")).toBeNull();
  });
  it("builds dialable phone links", () => {
    expect(telHref("+34 600 11 22 33")).toBe("tel:+34600112233");
    expect(telHref("112")).toBe("tel:112");
  });
});

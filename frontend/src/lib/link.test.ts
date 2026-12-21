import { describe, expect, it } from "vitest";
import { baseIsLocal, cardPayload, caregiverPayload, linkFor, pack, readCard, readCaregiver, readSharedLocation, unpack } from "./link";

const lucia = { name: "Lucía", age: 7, allergens: ["Milk", "Nuts"], severity: { Nuts: "anaphylaxis" as const }, custom_exclusions: ["kiwi"],
  caregiver_notes: "Lleva un autoinyector en la mochila.", contacts: [{ name: "Mamá", phone: "600 000 000" }, { name: "", phone: "" }] };

describe("shared links", () => {
  it("round-trips through deflate + base64url (URL-safe)", () => {
    const s = pack({ a: "ñ€😀", b: [1, 2] });
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(unpack(s)).toEqual({ a: "ñ€😀", b: [1, 2] });
    expect(unpack("not-valid")).toBeNull();
  });
  it("builds https://<app>/c/<kind>#d=… and reads it back", () => {
    const url = linkFor("p", caregiverPayload(lucia, 1), "https://ojo.example.app");
    expect(url).toMatch(/^https:\/\/ojo\.example\.app\/c\/p#d=[A-Za-z0-9_-]+$/);
    const u = new URL(url);
    const shared = readSharedLocation({ pathname: u.pathname, hash: u.hash })!;
    expect(shared.kind).toBe("p");
    const p = readCaregiver(shared.data)!;
    expect(p.n).toBe("Lucía");
    expect(p.al).toEqual([["Milk", ""], ["Nuts", "anaphylaxis"]]);
    expect(p.c).toEqual([["Mamá", "600 000 000"]]);        // empty contacts dropped
  });
  it("card payload keeps the language and only what the parent entered", () => {
    const p = readCard(linkFor("t", cardPayload(lucia, "de", undefined, 1), "https://x.app").split("#d=")[1])!;
    expect(p.l).toBe("de");
    expect(Object.keys(p).sort()).toEqual(["al", "c", "d", "ex", "l", "n", "v"]);
  });
  it("is short enough for a phone camera (QR < ~1 kB)", () => {
    expect(linkFor("t", cardPayload(lucia, "fr"), "https://ojo.example.app").length).toBeLessThan(400);
  });
  it("knows when links only work on this network", () => {
    expect(baseIsLocal("http://localhost:5173")).toBe(true);
    expect(baseIsLocal("http://192.168.1.20:5173")).toBe(true);
    expect(baseIsLocal("https://ojo.onrender.com")).toBe(false);
  });
  it("rejects other paths", () => { expect(readSharedLocation({ pathname: "/", hash: "#/inicio" })).toBeNull(); });
});

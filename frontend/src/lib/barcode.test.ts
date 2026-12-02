import { describe, expect, it } from "vitest";
import { gs1CheckDigit, upceToUpca, validateBarcode } from "./barcode";

describe("barcode validation", () => {
  it("validates EAN-13", () => {
    expect(validateBarcode("3017620422003")).toMatchObject({ valid: true, format: "EAN-13" });
    expect(validateBarcode("3017620422004").valid).toBe(false);
  });
  it("validates EAN-8 and UPC-A", () => {
    expect(validateBarcode("96385074")).toMatchObject({ valid: true, format: "EAN-8" });
    expect(validateBarcode("036000291452")).toMatchObject({ valid: true, format: "UPC-A" });
  });
  it("expands UPC-E", () => {
    expect(upceToUpca("04252614")).toBe("042100005264");
    expect(validateBarcode("04252614")).toMatchObject({ valid: true, format: "UPC-E" });
  });
  it("computes GS1 check digits", () => {
    expect(gs1CheckDigit("301762042200")).toBe(3);
  });
});

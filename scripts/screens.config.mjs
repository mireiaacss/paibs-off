// Shot list for scripts/screenshots.mjs: name, hash route, optional action(page), full (full-page), dark.
export const SHOTS = [
  { name: "v1-scan", hash: "scan" },
  { name: "v1-family", hash: "family" },
  { name: "v1-benchmark", hash: "benchmark", wait: 1500 },
  { name: "v1-result-text", hash: "scan", full: true, wait: 800, action: async (p) => {
      await p.getByRole("tab", { name: /text|type/i }).click();
      await p.locator("textarea").first().fill("Ingredientes: harina de trigo, azúcar, leche en polvo, avellanas, emulgente E322. Puede contener trazas de cacahuete.");
      await p.getByRole("button", { name: /check/i }).first().click();
      await p.waitForSelector("text=/Scan another/");
  } },
];

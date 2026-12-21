import { test, expect } from "@playwright/test";
import { go, openDemo } from "./helpers";

/** English UI words that must never appear on a Spanish screen (product names from OFF are excluded). */
const ENGLISH = /\b(Contains|May contain|Compare|Alerts?|Refresh|Not checked|Search|Settings|Loading|Share|Back|Cancel|Delete|Save|Edit|Scan(ned)?|History|Pantry|Basket|Family|Explore|Welcome|Try again|Something went wrong|could not|couldn't|No triggers|trigger|[Ii]ngredients?|Check the|Unknown|unsupported|traces of|Label|label|record|Open the|Retake|Photo|for this person|Allergens?)\b/;

const SCREENS = ["inicio", "escanear", "historial", "despensa", "cesta", "familia", "familia/demo-lucia", "explorar", "explorar?cat=galletas",
  "alertas", "tarjeta/demo-lucia", "cuidador/demo-lucia", "receta", "ajustes", "benchmark", "comparar"];

test("bug 7: no English on Spanish screens (rendered text)", async ({ page }) => {
  await openDemo(page);
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem("ojo.state.v2")!));
  const results = (state.history as { id: string }[]).slice(0, 20).map((h) => `resultado/${h.id}`);
  const bad: string[] = [];
  for (const s of [...SCREENS, ...results]) {
    await go(page, s);
    await page.waitForTimeout(700);
    // product names, brands and OFF ingredient text are data, not UI: marked with data-i18n-skip
    const text = await page.evaluate(() => {
      const clone = document.body.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("[data-i18n-skip]").forEach((n) => n.remove());
      return clone.innerText;
    });
    for (const line of text.split("\n")) { const m = line.match(ENGLISH); if (m) bad.push(`#/${s}: «${m[0]}» in “${line.trim().slice(0, 120)}”`); }
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("bug 7: the app starts in Spanish even when the phone is in English", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Empezar" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await ctx.close();
});

test("bug 7 (control): the detector does catch English when the app is switched to English", async ({ page }) => {
  await openDemo(page);
  await page.evaluate(() => localStorage.setItem("ojo.lang", "en"));
  await page.reload();
  await go(page, "comparar");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.body.innerText)).toMatch(ENGLISH);
});

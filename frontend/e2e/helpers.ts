import { expect, type Page, type APIRequestContext } from "@playwright/test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));

export const SHOTS = join(HERE, "..", "..", "docs", "figures", "e2e");

/** Fail the test on any uncaught page error (React crashes, failed lazy chunks…). */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/** Open the app with the example family (Lucía: leche, frutos de cáscara · Mateo: huevo, cacahuete). */
export async function openDemo(page: Page, hash = "") {
  await page.goto(`/?demo=1${hash ? `#/${hash}` : ""}`);
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
}

export async function go(page: Page, hash: string) {
  await page.evaluate((h) => { location.hash = `#/${h}`; }, hash);
}

export async function shot(page: Page, name: string, full = false) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: full });
}

/** Add a person through the real Familia editor. */
export async function addPerson(page: Page, name: string, allergens: string[]) {
  await go(page, "familia/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  for (const a of allergens) await page.getByRole("button", { name: a, exact: true }).click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
}

/** Ask the backend directly for per-person verdicts (the reference the UI must agree with). */
export async function serverVerdicts(request: APIRequestContext, barcode: string, profiles: object[]) {
  const r = await request.post("/api/scan", { multipart: { barcode, profiles_json: JSON.stringify(profiles), live_alternatives: "false" } });
  expect(r.ok()).toBeTruthy();
  return (await r.json()).verdict.members as { profile_id: string; verdict: string }[];
}

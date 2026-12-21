import { test, expect } from "@playwright/test";
import { go, openDemo, shot, watchErrors } from "./helpers";

test("bug 5: AESAN alerts are never empty, are dated, and matches are highlighted", async ({ page }) => {
  const errors = watchErrors(page);
  await openDemo(page);
  await go(page, "alertas");
  await expect(page.getByText(/No hemos podido consultar AESAN/)).toHaveCount(0);
  const latest = page.getByTestId("aesan-latest");
  await expect(latest.getByRole("heading", { name: "Últimas alertas de AESAN" })).toBeVisible();
  await expect(latest.getByText(/(Consultado|Copia guardada) el \d+ de [a-z]+/)).toBeVisible();
  expect(await latest.getByTestId("aesan-item").count()).toBeGreaterThanOrEqual(5);
  await expect(latest.getByTestId("aesan-item").filter({ hasText: "Coincide con un producto que escaneaste" }).first()).toBeVisible();
  await shot(page, "bug5-alertas", true);
  expect(errors).toEqual([]);
});

test("bug 5: with no scans at all, the latest AESAN alerts still show", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Saltar" }).click();
  await go(page, "alertas");
  await expect(page.getByTestId("aesan-item").first()).toBeVisible();
  expect(await page.getByTestId("aesan-item").count()).toBeGreaterThanOrEqual(5);
  await expect(page.getByText(/Copia guardada el \d+ de [a-z]+ de \d{4}/)).toBeVisible();
});

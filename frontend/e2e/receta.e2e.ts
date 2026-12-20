import { test, expect } from "@playwright/test";
import { go, openDemo, shot, watchErrors } from "./helpers";

test.beforeEach(async ({ page }) => { await openDemo(page); await go(page, "receta"); });

test("bug 1: a dish name with no ingredients («tortilla de patatas») works", async ({ page }) => {
  const errors = watchErrors(page);
  await page.getByLabel("Un plato por línea").fill("tortilla de patatas");
  await page.getByRole("button", { name: "Comprobar", exact: true }).click();
  const result = page.locator("#receta-resultado");
  await expect(result).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(result.getByText(/Normalmente lleva huevo/).first()).toBeVisible();
  await expect(result.getByText(/Pregunta en el restaurante/).first()).toBeVisible();
  await shot(page, "bug1-tortilla");
  expect(errors).toEqual([]);
});

test("bug 1: a multi-line menu with prices and an unknown dish never errors", async ({ page }) => {
  await page.getByLabel("Un plato por línea").fill(
    "ENTRANTES\nCroquetas caseras de jamón ...... 9,50 €\nPaella valenciana 14€\nPan amb tomàquet\nPlato sorpresa del chef Zumbo 12 €\nAlioli casero");
  await page.getByRole("button", { name: "Comprobar", exact: true }).click();
  const result = page.locator("#receta-resultado");
  await expect(result).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(result.getByText(/No reconocemos este plato/).first()).toBeVisible();
  await expect(result.getByText("Croquetas caseras de jamón")).toBeVisible();
  await expect(result.getByText(/Normalmente lleva leche/).first()).toBeVisible();   // croquetas → Lucía
  await shot(page, "bug1-carta", true);
});

test("bug 1: a pasted recipe ingredient list is read as one recipe", async ({ page }) => {
  await page.getByRole("button", { name: "Receta" }).click();
  await page.getByLabel(/receta/i).first().fill("200 g de harina de trigo\n2 huevos\n250 ml de leche entera\nuna pizca de sal");
  await page.getByRole("button", { name: "Comprobar", exact: true }).click();
  const result = page.locator("#receta-resultado");
  await expect(result.getByText(/Lucía\./)).toBeVisible();
  await expect(result.getByText(/Lleva leche/).first()).toBeVisible();
  await expect(result.getByText(/Lleva huevo/).first()).toBeVisible();
});

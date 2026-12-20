import { test, expect } from "@playwright/test";
import { go, shot, watchErrors } from "./helpers";

test("bug 2: the example family loads from the welcome screen", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Ver con una familia de ejemplo" }).click();
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  await expect(page.getByText("Lucía").first()).toBeVisible();
  await expect(page.getByText("Mateo").first()).toBeVisible();
  await shot(page, "bug2-familia-ejemplo");
  expect(errors).toEqual([]);
});

test("bug 2: the example family loads from Ajustes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Saltar" }).click();
  await go(page, "ajustes");
  await page.getByRole("button", { name: "Cargar una familia de ejemplo" }).click();
  await go(page, "familia");
  await expect(page.getByText("Lucía").first()).toBeVisible();
  await expect(page.getByText("Mateo").first()).toBeVisible();
});

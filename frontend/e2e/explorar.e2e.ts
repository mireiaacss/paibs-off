import { test, expect } from "@playwright/test";
import { go, openDemo, shot, watchErrors } from "./helpers";

test("bug 3: Explorar lists categories, searches and filters for the family", async ({ page }) => {
  const errors = watchErrors(page);
  await openDemo(page);
  await go(page, "explorar");
  // categories
  const galletas = page.getByRole("button", { name: /Galletas/ }).first();
  await expect(galletas).toBeVisible();
  await galletas.click();
  const items = page.locator("[data-testid=explore-item]");
  await expect(items.first()).toBeVisible();
  // family filter: on by default; switching it off shows at least as many products
  const filtered = Number((await page.getByTestId("explore-total").getAttribute("data-n")) ?? "0");
  await expect(page.getByRole("switch", { name: /Ocultar lo que tenga sus alérgenos/ })).toBeChecked();
  await page.getByText("Ocultar lo que tenga sus alérgenos", { exact: true }).click();   // tap the label, like a person
  await expect(page.getByRole("switch", { name: /Ocultar lo que tenga sus alérgenos/ })).not.toBeChecked();
  await expect.poll(async () => Number((await page.getByTestId("explore-total").getAttribute("data-n")) ?? "0")).toBeGreaterThan(filtered);
  // search
  await go(page, "explorar");
  await page.getByRole("searchbox").fill("nutella");
  await page.getByRole("searchbox").press("Enter");
  await expect(items.first()).toBeVisible();
  await expect(items.first()).toContainText(/nutella/i);
  await shot(page, "bug3-explorar");
  expect(errors).toEqual([]);
});

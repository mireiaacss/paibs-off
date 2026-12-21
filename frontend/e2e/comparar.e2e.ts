import { test, expect } from "@playwright/test";
import { addPerson, go, openDemo, serverVerdicts, shot, watchErrors } from "./helpers";

const SHORT: Record<string, RegExp> = {
  CONTAINS: /^Contiene$/, MAY_CONTAIN: /^Puede contener$/, UNCERTAIN: /^Revisar$/, NO_DETECTED_TRIGGERS: /^Sin detectar$/,
};

test("bug 4: 2 products × 3 people, every cell has the right verdict (incl. a person added after scanning)", async ({ page, request }) => {
  const errors = watchErrors(page);
  await openDemo(page);
  await addPerson(page, "Pablo", ["Gluten"]);          // added after every demo scan was made
  await go(page, "comparar");
  for (const n of [0, 1]) {
    await page.getByRole("button", { name: "Elige un producto" }).first().click();
    await page.getByRole("dialog").getByRole("button").filter({ hasText: n === 0 ? "Nutella" : "Galletas de Chocolate" }).first().click();
  }
  await expect(page.getByText("No se comprobó para esta persona")).toHaveCount(0);

  const state = await page.evaluate(() => JSON.parse(localStorage.getItem("ojo.state.v2")!));
  const people = state.members as { id: string; name: string; allergens: string[]; custom_exclusions: string[] }[];
  expect(people.map((p) => p.name)).toEqual(["Lucía", "Mateo", "Pablo"]);
  const recs = (state.history as { id: string; result: { product: { barcode: string; product_name: string } } }[]);
  for (const [col, name] of [[0, "Nutella"], [1, "Galletas de Chocolate"]] as const) {
    const code = recs.find((r) => r.result.product?.product_name?.includes(name))!.result.product.barcode;
    const truth = await serverVerdicts(request, code, people.map((p) => ({ ...p, role: "child", notes: "" })));
    for (const p of people) {
      const cell = page.getByTestId(`cmp-${p.id}-${col}`);
      await expect(cell).toHaveText(SHORT[truth.find((t) => t.profile_id === p.id)!.verdict]);
    }
  }
  await expect(page.getByText("Perfil de Pablo guardado")).toHaveCount(0, { timeout: 10_000 });
  await page.getByTestId(`cmp-${people[2].id}-0`).scrollIntoViewIfNeeded();
  await shot(page, "bug4-comparar");
  expect(errors).toEqual([]);
});

test("bug 4: the same person can't be added twice", async ({ page }) => {
  await openDemo(page);
  await go(page, "familia/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill("  lucía ");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Ya hay una persona llamada Lucía");
  await go(page, "familia");
  await expect(page.getByRole("heading", { name: "Lucía" })).toHaveCount(1);
});

test("bug 4: duplicates already saved on the phone are merged, keeping every allergen", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const m = (id: string, allergens: string[]) => ({ id, name: "Mireia", role: "adult", allergens, custom_exclusions: [], notes: "",
      color: "#C2410C", age: null, severity: {}, contacts: [], caregiver_notes: "" });
    localStorage.setItem("ojo.state.v2", JSON.stringify({ v: 2, members: [m("a", ["Milk"]), m("b", ["Gluten"])], activeIds: ["a", "b"],
      history: [], pantry: [], basket: [], dismissedAlerts: [], settings: { onboarded: true }, demo: false, importedServerProfiles: false }));
  });
  await page.reload();
  await go(page, "familia");
  await expect(page.getByRole("heading", { name: "Mireia" })).toHaveCount(1);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("ojo.state.v2")!));
  expect(st.members).toHaveLength(1);
  expect(st.members[0].allergens.sort()).toEqual(["Gluten", "Milk"]);
});

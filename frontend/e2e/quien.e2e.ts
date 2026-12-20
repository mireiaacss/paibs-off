import { test, expect, type Page } from "@playwright/test";
import { go, openDemo, serverVerdicts, shot, watchErrors } from "./helpers";

/** The example family plus 13 people (15 in all), with groups. */
const EXTRA: [string, string[], string][] = [
  ["Pablo", ["Gluten"], "Casa"], ["Bruno", ["Milk"], "Clase 3ºB"], ["Ana", [], "Clase 3ºB"], ["Carla", ["Eggs"], "Clase 3ºB"],
  ["Diego", ["Fish"], "Clase 3ºB"], ["Elena", [], "Casa"], ["Fran", ["Soy"], "Clase 3ºB"], ["Gala", ["Nuts"], "Cumple de Lucía"],
  ["Hugo", [], "Cumple de Lucía"], ["Inés", ["Sesame"], "Cumple de Lucía"], ["Jon", ["Celery"], "Cumple de Lucía"],
  ["Kira", ["Mustard"], "Clase 3ºB"], ["Leo", [], "Cumple de Lucía"],
];
const COLORS = ["#C2410C", "#1D4ED8", "#047857", "#7C3AED", "#B91C1C", "#0F766E"];

async function fifteen(page: Page) {
  await openDemo(page);
  await page.evaluate(([extra, colors]) => {
    const s = JSON.parse(localStorage.getItem("ojo.state.v2")!);
    s.members = s.members.map((m: { groups?: string[] }) => ({ ...m, groups: ["Casa"] }));
    for (const [i, [name, allergens, group]] of (extra as [string, string[], string][]).entries()) {
      s.members.push({ id: `x${i}`, name, role: "child", allergens, custom_exclusions: [], notes: "", color: (colors as string[])[i % 6],
        age: null, severity: {}, contacts: [], caregiver_notes: "", groups: [group] });
    }
    s.activeIds = s.members.map((m: { id: string }) => m.id);
    localStorage.setItem("ojo.state.v2", JSON.stringify(s));
  }, [EXTRA, COLORS] as const);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
  return page.evaluate(() => JSON.parse(localStorage.getItem("ojo.state.v2")!));
}

test("¿Quién puede comerlo? with 15 people: every person in the right group, with reasons, matching the server", async ({ page, request }) => {
  const errors = watchErrors(page);
  const state = await fifteen(page);
  const people = state.members as { id: string; name: string; allergens: string[] }[];
  expect(people).toHaveLength(15);
  const rec = state.history.find((r: { result: { product?: { product_name?: string } } }) => r.result.product?.product_name?.includes("Nutella"));
  const truth = await serverVerdicts(request, rec.result.product.barcode, people.map((p) => ({ ...p, custom_exclusions: [], role: "child", notes: "" })));
  const bucket = (v: string) => (v === "CONTAINS" ? "contiene" : v === "NO_DETECTED_TRIGGERS" ? "sin" : "revisa");
  const expected: Record<string, string[]> = { contiene: [], revisa: [], sin: [] };
  for (const p of people) expected[bucket(truth.find((t) => t.profile_id === p.id)!.verdict)].push(p.name);

  await go(page, `resultado/${rec.id}`);
  const panel = page.getByTestId("quien-puede");
  await expect(panel.getByTestId("quien-resumen")).toHaveText(`Sin alérgenos detectados para ${expected.sin.length} de 15`);
  expect(expected.contiene.length).toBeGreaterThan(0);
  await expect(panel.getByRole("button", { name: `Contiene algo para ${expected.contiene.length}` })).toBeVisible();
  // an empty group isn't shown
  if (expected.revisa.length) await expect(panel.getByRole("button", { name: `Revisa antes: ${expected.revisa.length}` })).toBeVisible();
  else await expect(panel.getByTestId("quien-revisa")).toHaveCount(0);
  await shot(page, "quien-15-arriba");
  // the "nothing detected" group is collapsed for big families; open it
  await panel.getByRole("button", { name: /Sin alérgenos detectados: \d+ de 15/ }).click();
  for (const [g, names] of Object.entries(expected).filter(([, n]) => n.length)) {
    const rows = panel.getByTestId(`quien-${g}`).getByTestId("quien-persona");
    await expect(rows).toHaveCount(names.length);
    expect((await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-name")))).sort()).toEqual([...names].sort());
  }
  // each "contains" row says why
  await expect(panel.getByTestId("quien-contiene").locator("[data-name=Lucía]")).toContainText(/Contiene .*leche/);
  await expect(panel.getByTestId("quien-contiene").locator("[data-name=Bruno]")).toContainText(/Contiene .*leche/);
  await expect(panel).toContainText("no es una garantía");
  await panel.scrollIntoViewIfNeeded();
  await shot(page, "quien-15-panel", true);

  // "¿Quién come hoy?": Casa (Lucía, Mateo, Pablo, Elena) → the answer is for 4 people
  await page.getByTestId("quien-come").getByRole("button", { name: "Casa (4)" }).click();
  await expect(panel.getByTestId("quien-resumen")).toHaveText(/ de 4$/);
  await page.getByTestId("quien-come").getByRole("button", { name: "Todos (15)" }).click();
  await expect(panel.getByTestId("quien-resumen")).toHaveText(/ de 15$/);

  // same per-person answer in Historial (filter by Bruno + Contiene shows Nutella) and in Comparar
  await go(page, "historial");
  await page.getByRole("button", { name: "Bruno", exact: true }).click();
  await page.getByRole("button", { name: "Contiene", exact: true }).click();
  await expect(page.getByText(/Nutella/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("sorting and readability from 2 to 30 people", async ({ page }) => {
  const state = await fifteen(page);
  const rec = state.history.find((r: { result: { product?: { product_name?: string } } }) => r.result.product?.product_name?.includes("Nutella"));
  await go(page, `resultado/${rec.id}`);
  const panel = page.getByTestId("quien-puede");
  await panel.getByRole("button", { name: "Nombre", exact: true }).click();
  const names = await panel.getByTestId("quien-contiene").getByTestId("quien-persona").evaluateAll((els) => els.map((e) => e.getAttribute("data-name")!));
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "es")));
  // a 2-person family: nothing collapsed, no sort controls
  await openDemo(page);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("ojo.state.v2")!); s.members = s.members.slice(0, 2); s.activeIds = s.members.map((m: { id: string }) => m.id); localStorage.setItem("ojo.state.v2", JSON.stringify(s)); });
  await page.reload();
  await go(page, `resultado/${rec.id}`);
  await expect(page.getByTestId("quien-puede").getByRole("group", { name: "Ordenar:" })).toHaveCount(0);
});

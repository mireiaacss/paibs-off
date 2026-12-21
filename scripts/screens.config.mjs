// Shot list for scripts/screenshots.mjs: name, hash route, optional action(page), full (full-page), dark, query, only.
// Every shot loads ?demo=1 (Lucía and Mateo, 20 real past scans) unless `query` says otherwise.

/** Open the most recent demo scan with this overall verdict, with the reveal animation. */
const openScan = (verdict) => async (p) => {
  const id = await p.evaluate((v) => JSON.parse(localStorage.getItem("ojo.state.v2")).history.find((h) => h.result.verdict.overall === v)?.id, verdict);
  if (!id) throw new Error(`no demo scan with verdict ${verdict}`);
  await p.evaluate((h) => { location.hash = h; }, `resultado/${id}?reveal=1`);
  await p.waitForTimeout(400);
};

/** Jump to a hash route built from the demo state. */
const toHash = (fn) => async (p) => {
  const h = await p.evaluate(fn);
  await p.evaluate((x) => { location.hash = x; }, h);
  await p.waitForTimeout(500);
};
const twoProducts = () => {
  const s = JSON.parse(localStorage.getItem("ojo.state.v2"));
  const withNut = s.history.filter((h) => h.result.product?.nutrition?.sugars != null);
  const a = withNut.find((h) => h.result.verdict.overall === "CONTAINS") ?? withNut[0];
  const b = withNut.find((h) => h.id !== a.id && h.result.verdict.overall !== "CONTAINS") ?? withNut[1];
  return `comparar/${a.id}/${b.id}`;
};
const firstMember = () => `familia/${JSON.parse(localStorage.getItem("ojo.state.v2")).members[0].id}`;

export const SHOTS = [
  { name: "01-inicio", hash: "inicio", wait: 1200 },
  { name: "01-inicio-full", hash: "inicio", full: true, only: "phone" },
  { name: "02-escanear", hash: "escanear" },
  { name: "02-escanear-texto", hash: "escanear?modo=texto" },
  { name: "03-resultado-contiene", hash: "inicio", action: openScan("CONTAINS") },
  { name: "03-resultado-contiene-full", hash: "inicio", full: true, only: "phone", action: openScan("CONTAINS") },
  { name: "03-resultado-puede", hash: "inicio", action: openScan("MAY_CONTAIN") },
  { name: "03-resultado-revisar", hash: "inicio", action: openScan("UNCERTAIN") },
  { name: "03-resultado-sin", hash: "inicio", action: openScan("NO_DETECTED_TRIGGERS") },
  { name: "05-historial", hash: "historial" },
  { name: "05-historial-filtros", hash: "historial", action: async (p) => {
      await p.getByRole("button", { name: "Lucía", exact: true }).click();
      await p.getByRole("button", { name: "Contiene", exact: true }).click();
  } },
  { name: "06-despensa", hash: "despensa" },
  { name: "06-despensa-full", hash: "despensa", full: true, only: "phone" },
  { name: "07-cesta", hash: "cesta" },
  { name: "07-cesta-full", hash: "cesta", full: true, only: "phone" },
  { name: "08-comparar", hash: "inicio", full: true, only: "phone", action: toHash(twoProducts) },
  { name: "08-comparar-vista", hash: "inicio", action: toHash(twoProducts) },
  { name: "09-familia", hash: "familia" },
  { name: "09-familia-editar", hash: "inicio", full: true, only: "phone", action: toHash(firstMember) },
  { name: "10-alertas", hash: "alertas", wait: 1200 },
  { name: "10-alertas-full", hash: "alertas", full: true, only: "phone", wait: 1200 },
  { name: "10-resultado-alerta", hash: "inicio", wait: 800, action: toHash(() => "resultado/demo-8435257023144") },
  { name: "11-explorar", hash: "explorar", wait: 800 },
  { name: "11-explorar-galletas", hash: "explorar?cat=en:biscuits", wait: 1000 },
  { name: "11-explorar-sin-filtro", hash: "explorar?cat=en:biscuits", wait: 1000, only: "phone", action: async (p) => {
      await p.getByRole("switch").click({ force: true });
      await p.waitForTimeout(800);
  } },
  { name: "12-tarjeta", hash: "inicio", action: toHash(() => "tarjeta/demo-lucia?lang=fr") },
  { name: "12-tarjeta-full", hash: "inicio", full: true, only: "phone", action: toHash(() => "tarjeta/demo-lucia?lang=de") },
  { name: "12-tarjeta-qr", hash: "inicio", only: "phone", action: async (p) => {
      await toHash(() => "tarjeta/demo-mateo?lang=it")(p);
      await p.getByRole("button", { name: "QR", exact: true }).click();
      await p.waitForTimeout(500);
  } },
  { name: "13-receta-carta", hash: "receta", full: true, only: "phone", action: async (p) => {
      await p.getByRole("button", { name: "Probar con un ejemplo" }).click();
      await p.waitForTimeout(1200);
  } },
  { name: "13-receta-carta-vista", hash: "receta", action: async (p) => {
      await p.getByRole("button", { name: "Probar con un ejemplo" }).click();
      await p.waitForTimeout(1200);
  } },
  { name: "13-receta-receta", hash: "receta", full: true, only: "phone", action: async (p) => {
      await p.getByRole("button", { name: "Receta", exact: true }).click();
      await p.getByRole("button", { name: "Probar con un ejemplo" }).click();
      await p.waitForTimeout(1200);
  } },
  { name: "14-cuidador-compartir", hash: "inicio", full: true, only: "phone", action: toHash(() => "cuidador/demo-mateo") },
  { name: "14-cuidador-vista", hash: "inicio", full: true, only: "phone", action: async (p) => {
      await toHash(() => "cuidador/demo-lucia")(p);
      await p.getByRole("button", { name: "Vista previa" }).click();
      await p.waitForTimeout(600);
  } },
  { name: "14-cuidador-vista-arriba", hash: "inicio", action: async (p) => {
      await toHash(() => "cuidador/demo-lucia")(p);
      await p.getByRole("button", { name: "Vista previa" }).click();
      await p.waitForTimeout(600);
  } },
  { name: "04-inicio-oscuro", hash: "inicio", dark: true },
  { name: "15-bienvenida", hash: "inicio", query: "?" },
  { name: "15-bienvenida-persona", hash: "inicio", query: "?", only: "phone", full: true, action: async (p) => {
      await p.getByRole("button", { name: "Empezar" }).click();
      await p.getByLabel("Tu nombre (opcional)").fill("Elena");
      await p.getByRole("button", { name: "Siguiente" }).click();
      await p.getByLabel("Nombre", { exact: true }).fill("Lucía");
      for (const a of ["Leche", "Frutos de cáscara"]) await p.getByRole("button", { name: a, exact: true }).first().click();
      await p.getByRole("button", { name: "Frutos de cáscara", exact: true }).last().click();
  } },
  { name: "15-bienvenida-listo", hash: "inicio", query: "?", only: "phone", action: async (p) => {
      await p.getByRole("button", { name: "Empezar" }).click();
      await p.getByLabel("Tu nombre (opcional)").fill("Elena");
      await p.getByRole("button", { name: "Siguiente" }).click();
      await p.getByRole("button", { name: "Lo haré después" }).click();
  } },
  { name: "16-ajustes", hash: "ajustes", full: true, only: "phone" },
  { name: "16-lupa", hash: "ajustes", only: "phone", action: async (p) => {
      await p.getByRole("switch", { name: /Modo lupa/ }).click({ force: true });
      await p.evaluate(() => { location.hash = "inicio"; });
      await p.waitForTimeout(800);
  } },
  { name: "16-benchmark", hash: "benchmark", full: true, only: "phone", wait: 800 },
];

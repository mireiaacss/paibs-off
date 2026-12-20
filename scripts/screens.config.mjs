// Shot list for scripts/screenshots.mjs: name, hash route, optional action(page), full (full-page), dark, query, only.
// Every shot loads ?demo=1 (Lucía and Mateo, 20 real past scans) unless `query` says otherwise.

/** Open the most recent demo scan with this overall verdict, with the reveal animation. */
const openScan = (verdict) => async (p) => {
  const id = await p.evaluate((v) => JSON.parse(localStorage.getItem("ojo.state.v2")).history.find((h) => h.result.verdict.overall === v)?.id, verdict);
  if (!id) throw new Error(`no demo scan with verdict ${verdict}`);
  await p.evaluate((h) => { location.hash = h; }, `resultado/${id}?reveal=1`);
  await p.waitForTimeout(400);
};

export const SHOTS = [
  { name: "01-inicio", hash: "inicio" },
  { name: "01-inicio-full", hash: "inicio", full: true, only: "phone" },
  { name: "02-escanear", hash: "escanear" },
  { name: "02-escanear-texto", hash: "escanear?modo=texto" },
  { name: "03-resultado-contiene", hash: "inicio", action: openScan("CONTAINS") },
  { name: "03-resultado-contiene-full", hash: "inicio", full: true, only: "phone", action: openScan("CONTAINS") },
  { name: "03-resultado-puede", hash: "inicio", action: openScan("MAY_CONTAIN") },
  { name: "03-resultado-revisar", hash: "inicio", action: openScan("UNCERTAIN") },
  { name: "03-resultado-sin", hash: "inicio", action: openScan("NO_DETECTED_TRIGGERS") },
  { name: "04-inicio-oscuro", hash: "inicio", dark: true },
  { name: "00-vacio", hash: "inicio", query: "?" },
];

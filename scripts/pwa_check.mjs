// Offline check for the PWA (feature 16): load once online, then cut the network and use the app.
//   node scripts/pwa_check.mjs        (needs frontend/dist; starts its own backend on :8766)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(ROOT, "frontend", "package.json"))("@playwright/test");
const PORT = 8766, BASE = `http://127.0.0.1:${PORT}`;
const py = existsSync(join(ROOT, ".venv", "bin", "python")) ? join(ROOT, ".venv", "bin", "python") : "python3";
const server = spawn(py, ["-m", "uvicorn", "backend.app.main:app", "--port", String(PORT)], {
  cwd: ROOT, stdio: "ignore", env: { ...process.env, PAIBS_OFFLINE: "1", PAIBS_DB_PATH: join(mkdtempSync(join(tmpdir(), "ojo-pwa-")), "db.sqlite3") },
});
const up = async () => { try { return (await fetch(`${BASE}/api/health`)).ok; } catch { return false; } };
for (let i = 0; i < 120 && !(await up()); i++) await new Promise((r) => setTimeout(r, 250));

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` (${detail})` : ""}`); };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "es-ES" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?demo=1`, { waitUntil: "networkidle" });
  const manifest = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
  check("manifest served and parseable", manifest.short_name === "Ojo" && manifest.icons.length >= 3);
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
  check("service worker active", sw);
  await page.reload({ waitUntil: "networkidle" });   // let the worker control the page and fill the API cache
  await page.evaluate(() => { location.hash = "alertas"; });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { location.hash = "explorar"; });
  await page.waitForTimeout(1200);

  await ctx.setOffline(true);
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(800);
  const screens = [
    ["inicio", "Elena"], ["familia", "Lucía"], ["historial", "Nutella"], ["cesta", "Cesta"],
    ["tarjeta/demo-lucia?lang=de", "Lebensmittelallergie"], ["cuidador/demo-lucia", "Perfil para cuidadores"],
    ["alertas", "Delicias de Galleta María"], ["explorar", "Galletas"], ["ajustes", "Modo lupa"],
  ];
  for (const [hash, text] of screens) {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForTimeout(700);
    const body = await page.locator("body").innerText();
    check(`offline: #/${hash}`, body.includes(text), body.includes(text) ? "" : `missing «${text}»`);
  }
  await page.evaluate(() => { location.hash = "inicio"; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(ROOT, "docs", "figures", "screens", "17-sin-conexion-phone.png") });
  await ctx.close();
} finally {
  await browser.close();
  server.kill();
}
const passed = results.filter((r) => r.ok).length;
writeFileSync(join(ROOT, "docs", "pwa_offline_check.json"), JSON.stringify({ run_at: new Date().toISOString(), passed, total: results.length, results }, null, 1));
console.log(`\n${passed}/${results.length} offline checks passed`);
process.exit(passed === results.length ? 0 : 1);

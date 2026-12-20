#!/usr/bin/env node
/**
 * Screenshots of every screen and state, at phone (390x844, 3x) and desktop (1280x900) size.
 *
 *   node scripts/screenshots.mjs                 # all shots -> docs/figures/screens/
 *   node scripts/screenshots.mjs inicio result   # only shots whose name contains one of these words
 *   OUT=docs/figures/screens/before node scripts/screenshots.mjs
 *
 * Starts its own backend (uvicorn on port 8765) in offline mode with a throw-away database, so
 * screenshots are deterministic and never touch your real profiles. Needs frontend/dist (npm run build)
 * and Playwright's Chromium (cd frontend && npx playwright install chromium).
 * The app is opened with ?demo=1, which fills it with demo data computed by the real pipeline.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(ROOT, "frontend", "package.json"));
const { chromium } = require("@playwright/test");

const PORT = Number(process.env.PORT || 8765);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = resolve(ROOT, process.env.OUT || "docs/figures/screens");
const ONLY = process.argv.slice(2);
const VIEWPORTS = [
  { tag: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  { tag: "desktop", viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 },
];

const { SHOTS } = await import(join(ROOT, "scripts", "screens.config.mjs"));

async function up() {
  try { return (await fetch(`${BASE}/api/health`)).ok; } catch { return false; }
}

async function startServer() {
  if (await up()) return null;
  const py = existsSync(join(ROOT, ".venv", "bin", "python")) ? join(ROOT, ".venv", "bin", "python") : "python3";
  const tmp = mkdtempSync(join(tmpdir(), "labelcheck-shots-"));
  const proc = spawn(py, ["-m", "uvicorn", "backend.app.main:app", "--port", String(PORT)], {
    cwd: ROOT, stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, PAIBS_OFFLINE: "1", USE_DENSE_EMBEDDINGS: "0", PAIBS_DB_PATH: join(tmp, "shots.sqlite3") },
  });
  let err = "";
  proc.stderr.on("data", (d) => { err += d; });
  for (let i = 0; i < 120; i++) {
    if (await up()) return proc;
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error(`backend did not start:\n${err.slice(-2000)}`);
}

const server = await startServer();
const browser = await chromium.launch();
mkdirSync(OUT, { recursive: true });
let n = 0;
try {
  for (const vp of VIEWPORTS) {
    for (const shot of SHOTS) {
      if (ONLY.length && !ONLY.some((w) => shot.name.includes(w))) continue;
      if (shot.only && shot.only !== vp.tag) continue;
      const ctx = await browser.newContext({
        viewport: vp.viewport, deviceScaleFactor: vp.deviceScaleFactor, isMobile: vp.isMobile, hasTouch: vp.hasTouch,
        locale: shot.locale || "es-ES", colorScheme: shot.dark ? "dark" : "light",
        reducedMotion: "reduce",   // stable frames: animations jump to their end state
        permissions: [],
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${BASE}/${shot.query ?? "?demo=1"}${shot.hash ? `#${shot.hash}` : ""}`, { waitUntil: "networkidle" });
      if (shot.action) await shot.action(page);
      await page.waitForTimeout(shot.wait ?? 400);
      const file = join(OUT, `${shot.name}-${vp.tag}.png`);
      await page.screenshot({ path: file, fullPage: !!shot.full });
      if (errors.length) console.warn(`  ! ${shot.name}: page errors: ${errors.join(" | ")}`);
      console.log(`  ${file.replace(ROOT + "/", "")}`);
      n++;
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  if (server) server.kill();
}
console.log(`${n} screenshots`);

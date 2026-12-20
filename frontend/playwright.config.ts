/**
 * End-to-end tests: a real Chromium at phone size, clicking through the built app served by the real
 * FastAPI backend with demo data.
 *
 *   npm run e2e                              # builds, starts a fresh offline backend on :8790, runs e2e/
 *   E2E_BASE_URL=https://… npx playwright test   # same tests against a deployed app (no local server)
 *
 * The local backend is always a fresh process (never reused), so a stale dev server can't hide a bug.
 */
import { defineConfig } from "@playwright/test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8790;
const REMOTE = process.env.E2E_BASE_URL;
const py = process.env.PYTHON ?? (existsSync(join(ROOT, ".venv/bin/python")) ? join(ROOT, ".venv/bin/python") : "python3");

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: REMOTE ? 1 : 0,           // a cold-starting free host may drop the first request
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e-report" }]],
  outputDir: "e2e-results",
  use: {
    baseURL: REMOTE ?? `http://127.0.0.1:${PORT}`,
    browserName: "chromium",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    serviceWorkers: "block",          // the PWA cache must not answer for the server under test
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: REMOTE ? undefined : {
    command: `${py} -m uvicorn backend.app.main:app --port ${PORT}`,
    cwd: ROOT,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { PAIBS_OFFLINE: "1", USE_DENSE_EMBEDDINGS: "0", PAIBS_DB_PATH: join(mkdtempSync(join(tmpdir(), "e2e-")), "db.sqlite3") },
  },
});

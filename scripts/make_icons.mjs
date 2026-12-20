// Render the PWA icons from frontend/public/icon.svg (deterministic: same SVG -> same PNGs).
//   node scripts/make_icons.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(ROOT, "frontend", "package.json"))("@playwright/test");
const OUT = join(ROOT, "frontend", "public", "icons");
const svg = readFileSync(join(ROOT, "frontend", "public", "icon.svg"), "utf8");
// Maskable: full-bleed background, the eye kept inside the 80% safe zone.
const maskable = svg.replace('rx="112"', 'rx="0"').replace("translate(64 64) scale(12)", "translate(112 112) scale(9)");

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, src] of [["icon-192.png", 192, svg], ["icon-512.png", 512, svg], ["maskable-512.png", 512, maskable], ["apple-touch-icon.png", 180, maskable]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${src.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: join(OUT, name), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(name);
}
await browser.close();

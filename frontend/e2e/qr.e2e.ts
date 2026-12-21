import { test, expect, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { go, openDemo, shot } from "./helpers";

const jsqrPath = createRequire(import.meta.url).resolve("jsqr/dist/jsQR.js");

/** Rasterise the QR <svg> in the page and decode it with jsQR. */
async function decodeQr(page: Page): Promise<string> {
  await page.locator("[data-testid=qr] svg").first().waitFor();
  await page.addScriptTag({ path: jsqrPath });
  return page.evaluate(async () => {
    const svg = document.querySelector("[data-testid=qr] svg") as SVGSVGElement;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    await img.decode();
    const size = 600, pad = 40;
    const c = document.createElement("canvas"); c.width = c.height = size + 2 * pad;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, pad, pad, size, size);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const res = (window as unknown as { jsQR: (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null }).jsQR(data.data, c.width, c.height);
    return res?.data ?? "";
  });
}

/** QR links point at the public app URL; in tests, open the same path + fragment on the server under test. */
function local(url: string) { const u = new URL(url); return `${u.pathname}${u.hash}`; }

test("bug 6: the restaurant-card QR is a URL that opens the card", async ({ page, context }) => {
  await openDemo(page);
  await go(page, "tarjeta/demo-lucia?lang=de");
  await page.getByRole("button", { name: "QR" }).click();
  const url = await decodeQr(page);
  expect(url).toMatch(/^https?:\/\/[^/]+\/c\/t#d=[A-Za-z0-9_-]+$/);
  await shot(page, "bug6-qr-tarjeta");
  const other = await context.newPage();            // a stranger's phone: no family data at all
  await other.goto(local(url));
  await expect(other.getByText("Lebensmittelallergie").first()).toBeVisible();
  await expect(other.getByText("Lucía").first()).toBeVisible();
  await expect(other.getByText("Schalenfrüchte").first()).toBeVisible();
  await shot(other, "bug6-qr-tarjeta-abierta");
});

test("bug 6: the caregiver QR is a URL that opens the read-only profile", async ({ page, browser }) => {
  await openDemo(page);
  await go(page, "cuidador/demo-lucia");
  const url = await decodeQr(page);
  expect(url).toMatch(/^https?:\/\/[^/]+\/c\/p#d=[A-Za-z0-9_-]+$/);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, locale: "es-ES", serviceWorkers: "block" });
  const other = await ctx.newPage();
  await other.goto(local(url));
  await expect(other.getByRole("link", { name: /Llamar al 112/ })).toBeVisible();
  await expect(other.getByText("Lucía").first()).toBeVisible();
  await expect(other.getByText(/autoinyector/)).toBeVisible();
  await shot(other, "bug6-qr-cuidador-abierto");
  await ctx.close();
});

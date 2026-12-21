import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

/** Emits dist/sw.js with every built file precached; the version is a hash of those files' names. */
function serviceWorker(): Plugin {
  return {
    name: "ojo-sw",
    apply: "build",
    generateBundle(_, bundle) {
      const pub = (dir: string, base = ""): string[] => readdirSync(dir).flatMap((f) =>
        statSync(join(dir, f)).isDirectory() ? pub(join(dir, f), `${base}${f}/`) : [`/${base}${f}`]);
      const files = ["/", "/index.html", ...Object.keys(bundle).map((f) => `/${f}`), ...pub("public")]
        .filter((f) => !f.endsWith(".map") && f !== "/sw.js")
        // fonts: only the Latin woff2 subsets up front; others are cached the first time they are used
        .filter((f) => !/\.woff2?$/.test(f) || (f.endsWith(".woff2") && /-latin-(ext-)?[\w-]*\.woff2$|-latin-/.test(f)))
        .sort();
      const version = createHash("sha256").update(files.join("\n")).digest("hex").slice(0, 12);
      const source = readFileSync("pwa/sw.template.js", "utf8")
        .replace("__VERSION__", version).replace("__PRECACHE__", JSON.stringify(files, null, 1));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

// Camera access needs a secure context. localhost is fine; to test on a phone over
// the LAN run `HTTPS=1 npm run dev -- --host` (self-signed certificate).
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker(), ...(process.env.HTTPS === "1" ? [basicSsl()] : [])],
  server: {
    proxy: { "/api": { target: process.env.API_URL ?? "http://127.0.0.1:8000", changeOrigin: true } },
  },
  test: { environment: "node", exclude: ["e2e/**", "node_modules/**", "dist/**"] },
});

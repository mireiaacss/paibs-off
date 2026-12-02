import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

// Camera access needs a secure context. localhost is fine; to test on a phone over
// the LAN run `HTTPS=1 npm run dev -- --host` (self-signed certificate).
export default defineConfig({
  plugins: [react(), tailwindcss(), ...(process.env.HTTPS === "1" ? [basicSsl()] : [])],
  server: {
    proxy: { "/api": { target: process.env.API_URL ?? "http://127.0.0.1:8000", changeOrigin: true } },
  },
  test: { environment: "node" },
});

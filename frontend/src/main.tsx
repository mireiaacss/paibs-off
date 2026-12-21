import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/bricolage-grotesque/index.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./index.css";
import { lazy, Suspense } from "react";
import App from "./App";
import { readSharedLocation } from "./lib/link";

// A shared link (/c/p#d=… or /c/t#d=…) opens a read-only page for someone who doesn't use the app.
const Compartido = lazy(() => import("./views/Compartido"));
const shared = readSharedLocation() !== null;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {shared ? <Suspense fallback={null}><Compartido /></Suspense> : <App />}
  </StrictMode>,
);

// PWA: offline shell. Production only, so the dev server never serves a stale cache.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => undefined); });
}

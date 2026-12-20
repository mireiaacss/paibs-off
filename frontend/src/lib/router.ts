/** Tiny hash router: "#/resultado/abc" -> { name: "resultado", params: ["abc"], query }. */
import { useSyncExternalStore } from "react";

export interface Route { name: string; params: string[]; query: URLSearchParams; path: string }

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, qs = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || "inicio", params: parts.slice(1), query: new URLSearchParams(qs), path };
}

let route = parse();
const subs = new Set<() => void>();
window.addEventListener("hashchange", () => { route = parse(); subs.forEach((f) => f()); });

export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => route);
export function go(path: string, opts: { replace?: boolean } = {}) {
  const h = `#/${path.replace(/^\/+/, "")}`;
  if (opts.replace) { history.replaceState(null, "", h); route = parse(); subs.forEach((f) => f()); }
  else location.hash = h;
}
export const back = (fallback = "inicio") => (history.length > 1 ? history.back() : go(fallback));

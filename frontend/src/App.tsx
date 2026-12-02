import { useEffect, useState } from "react";
import { useProfiles } from "./lib/useProfiles";
import { ScanView } from "./views/ScanView";
import { ProfilesView } from "./views/ProfilesView";
import { BenchmarkView } from "./views/BenchmarkView";

type Tab = "scan" | "family" | "benchmark";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "scan", label: "Scan", icon: "M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8" },
  { id: "family", label: "Family", icon: "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20a6 6 0 0112 0M17 11a2.5 2.5 0 100-5M21 20a5 5 0 00-4-4.9" },
  { id: "benchmark", label: "Benchmark", icon: "M4 20h16M7 16V10M12 16V5M17 16v-4" },
];

const BANNER = "Always verify the physical packaging label. Automated scans can miss recipe changes or misread text.";

export default function App() {
  const store = useProfiles();
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || "scan");
  const [sensitivity, setSensitivity] = useState(() => localStorage.getItem("labelcheck.sensitivity") ?? "maximum");
  useEffect(() => { localStorage.setItem("labelcheck.sensitivity", sensitivity); }, [sensitivity]);
  useEffect(() => { history.replaceState(null, "", `#${tab}`); window.scrollTo(0, 0); }, [tab]);
  useEffect(() => {
    const onHash = () => { const t = location.hash.slice(1) as Tab; if (TABS.some((x) => x.id === t)) setTab(t); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col">
      {/* Persistent, non-dismissible verification notice */}
      <div role="note" className="sticky top-0 z-30 border-b-2 border-ink bg-ink px-4 py-2 text-[13px] leading-snug text-paper">
        <span className="mr-1.5 inline-block rounded-[2px] bg-paper px-1 font-mono text-[11px] font-medium text-ink">CHECK</span>
        {BANNER}
      </div>
      <header className="flex items-baseline justify-between px-4 pb-1 pt-5">
        <p className="font-display text-2xl">Label Check</p>
        <p className="text-xs text-ink-faint">for families with food allergies</p>
      </header>
      <main className="flex-1 px-4 pb-28 pt-4">
        {tab === "scan" && <ScanView store={store} sensitivity={sensitivity} />}
        {tab === "family" && <ProfilesView store={store} sensitivity={sensitivity} setSensitivity={setSensitivity} />}
        {tab === "benchmark" && <BenchmarkView />}
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto grid max-w-2xl grid-cols-3">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-xs ${tab === t.id ? "font-semibold text-ink" : "text-ink-faint"}`}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={tab === t.id ? 2.2 : 1.6} strokeLinecap="round" aria-hidden><path d={t.icon} /></svg>
              {t.label}
              <span className={`h-[3px] w-6 rounded-full ${tab === t.id ? "bg-ink" : "bg-transparent"}`} />
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

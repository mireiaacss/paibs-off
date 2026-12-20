import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Verdict } from "../types";
import type { Member } from "../lib/store";
import { TONE, allergenName, verdictLabel, verdictShort } from "../lib/verdict";
import { AllergenIcon, Icon, type IconName } from "./Icons";
import { t } from "../i18n";
import { ApiError } from "../lib/api";

export function Avatar({ m, size = 40, ring = false, inverse = false }: { m: Pick<Member, "name" | "color">; size?: number; ring?: boolean; inverse?: boolean }) {
  return (
    <span aria-hidden className={`inline-grid shrink-0 place-items-center rounded-full font-display font-extrabold ${ring ? "ring-[3px] ring-white" : ""}`}
      style={{ width: size, height: size, background: inverse ? "#fff" : m.color, color: inverse ? m.color : "#fff", fontSize: size * 0.46 }}>
      {(m.name || "?").trim().charAt(0).toLocaleUpperCase()}
    </span>
  );
}

export function VerdictPill({ v, short = false, className = "" }: { v: Verdict; short?: boolean; className?: string }) {
  const s = TONE[v];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 font-display text-[13px] font-extrabold tracking-tight ${s.bg} ${s.fg} ${className}`}>
      {short ? verdictShort(v) : verdictLabel(v)}
    </span>
  );
}

export function AllergenChip({ a, tone = "plain", size = "md" }: { a: string; tone?: "plain" | "onColor" | "contains" | "may"; size?: "sm" | "md" }) {
  const cls = {
    plain: "bg-surface text-ink border border-line",
    onColor: "bg-white/20 text-white",
    contains: "bg-tomate text-white",
    may: "bg-azafran text-tinta",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-semibold ${size === "sm" ? "py-0.5 pl-1 pr-2 text-xs" : "py-1 pl-1.5 pr-2.5 text-sm"} ${cls}`}>
      <AllergenIcon allergen={a} size={size === "sm" ? 15 : 18} />{allergenName(a)}
    </span>
  );
}

export function ProductThumb({ src, size = 52, className = "" }: { src?: string; size?: number; className?: string }) {
  const [ok, setOk] = useState(!!src);
  return ok && src ? (
    <img src={src} alt="" loading="lazy" onError={() => setOk(false)}
      className={`shrink-0 rounded-[14px] border-2 border-line bg-white object-contain ${className}`} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-[14px] border-2 border-dashed border-line text-ink-soft ${className}`} style={{ width: size, height: size }}>
      <Icon name="scan" size={size * 0.42} />
    </span>
  );
}

const NUTRI: Record<string, string> = { a: "#038141", b: "#85BB2F", c: "#FECB02", d: "#EE8100", e: "#E63E11" };
export function NutriScore({ grade, size = "md" }: { grade?: string; size?: "sm" | "md" }) {
  if (!grade || !NUTRI[grade]) return null;
  const dark = grade === "c" || grade === "b";
  return (
    <span title={t("nutri.titulo", { g: grade.toUpperCase() })} aria-label={t("nutri.titulo", { g: grade.toUpperCase() })}
      className={`inline-grid place-items-center rounded-[8px] font-display font-extrabold ${size === "sm" ? "h-6 w-6 text-sm" : "h-9 w-9 text-lg"}`}
      style={{ background: NUTRI[grade], color: dark ? "#24122B" : "#fff" }}>{grade.toUpperCase()}</span>
  );
}
export function NovaBadge({ group, size = "md" }: { group?: number | null; size?: "sm" | "md" }) {
  if (!group) return null;
  return (
    <span aria-label={t("nova.titulo", { n: group })} title={t("nova.titulo", { n: group })}
      className={`inline-grid place-items-center rounded-[8px] border-2 border-ink font-display font-extrabold ${size === "sm" ? "h-6 w-6 text-sm" : "h-9 w-9 text-lg"}`}>{group}</span>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-7 flex items-baseline justify-between gap-3">
      <h2 className="text-[22px]">{children}</h2>
      {action}
    </div>
  );
}

export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} className="min-h-11 text-sm font-semibold underline decoration-2 underline-offset-4">{children}</button>;
}

export function Btn({ children, onClick, kind = "primary", icon, className = "", disabled, type = "button" }: {
  children: ReactNode; onClick?: () => void; kind?: "primary" | "secondary" | "ghost" | "danger"; icon?: IconName;
  className?: string; disabled?: boolean; type?: "button" | "submit";
}) {
  const k = {
    primary: "bg-tinta text-white dark:bg-azafran dark:text-tinta border-2 border-tinta dark:border-azafran",
    secondary: "card-hard press text-ink",
    ghost: "text-ink border-2 border-line bg-transparent",
    danger: "bg-tomate text-white border-2 border-tomate",
  }[kind];
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 font-display text-[17px] font-extrabold tracking-tight ${k} ${className}`}>
      {icon && <Icon name={icon} size={20} />}{children}
    </button>
  );
}

export function IconButton({ name, label, onClick, className = "", size = 22 }: { name: IconName; label: string; onClick: () => void; className?: string; size?: number }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className={`inline-grid h-11 w-11 place-items-center rounded-full ${className}`}>
      <Icon name={name} size={size} />
    </button>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-2">
      <span><span className="block font-semibold">{label}</span>{hint && <span className="block text-sm text-ink-soft">{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={`relative h-8 w-14 shrink-0 rounded-full border-2 border-ink transition-colors ${checked ? "bg-oliva" : "bg-surface"} peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-azafran`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full border-2 border-ink bg-white transition-all ${checked ? "left-[26px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label={t("comun.cargando")} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl bg-surface p-2"><Skeleton className="h-12 w-12" />
          <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-3/4" /><Skeleton className="h-3 w-1/3" /></div></div>
      ))}
    </div>
  );
}

/** Bottom sheet: slides up, drag the handle (or swipe down) to close, Escape closes, focus moves in. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal aria-label={title}>
      <button aria-label={t("comun.cerrar")} onClick={onClose} className="fade-in absolute inset-0 bg-tinta/55" />
      <div ref={ref} tabIndex={-1} className="sheet-up relative max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-[30px] bg-bg px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] outline-none"
        style={{ transform: dy ? `translateY(${dy}px)` : undefined }}
        onPointerDown={(e) => { if ((e.target as HTMLElement).dataset.grab) { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture(e.pointerId); } }}
        onPointerMove={(e) => { if (start.current != null) setDy(Math.max(0, e.clientY - start.current)); }}
        onPointerUp={() => { if (dy > 90) onClose(); setDy(0); start.current = null; }}>
        <div data-grab="1" className="sticky top-0 z-10 -mx-5 flex cursor-grab justify-center bg-bg pb-2 pt-3">
          <span data-grab="1" className="h-1.5 w-12 rounded-full bg-line" />
        </div>
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-2xl">{title}</h2>
          <IconButton name="close" label={t("comun.cerrar")} onClick={onClose} className="-mr-2 -mt-1" />
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- toasts ----------
interface Toast { id: number; text: string; tone: "ok" | "warn" | "danger"; action?: { label: string; run: () => void } }
let toasts: Toast[] = [];
const tsubs = new Set<() => void>();
export function toast(text: string, tone: Toast["tone"] = "ok", action?: Toast["action"]) {
  const id = Date.now() + Math.random();
  toasts = [...toasts, { id, text, tone, action }];
  tsubs.forEach((f) => f());
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== id); tsubs.forEach((f) => f()); }, 3600);
}
export function Toasts() {
  const list = useSyncExternalStore((f) => { tsubs.add(f); return () => tsubs.delete(f); }, () => toasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex flex-col items-center gap-2 px-4">
      {list.map((x) => (
        <div key={x.id} className={`toast-in pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border-2 border-tinta px-4 py-3 font-semibold shadow-[4px_4px_0_#24122B] ${
          x.tone === "danger" ? "bg-tomate text-white" : x.tone === "warn" ? "bg-azafran text-tinta" : "bg-surface text-ink"}`}>
          <span>{x.text}</span>
          {x.action && <button onClick={x.action.run} className="min-h-11 shrink-0 underline decoration-2 underline-offset-4">{x.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return t("error.red");
    if (e.status === 404) return t("error.no_encontrado");
    if (e.status === 503) return t("error.sin_conexion");
    if (e.status === 422) return t("error.datos");
  }
  return t("error.generico");
}

export function Empty({ art, title, text, action }: { art: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-4 w-44">{art}</div>
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-2 max-w-xs text-ink-soft">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

// ---------- shared list pieces ----------
export function PageHeader({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 pb-1 pt-5">
      <div className="min-w-0"><h1 className="display text-[44px]">{title}</h1>{sub && <p className="mt-2 text-ink-soft">{sub}</p>}</div>
      {action}
    </header>
  );
}

/** Small avatars ringed in each member's verdict colour, with a screen-reader sentence. */
const WORST: Record<Verdict, number> = { CONTAINS: 0, MAY_CONTAIN: 1, UNCERTAIN: 2, NO_DETECTED_TRIGGERS: 3 };
/** Avatars with a verdict dot; past `max`, the most serious first and "+N" for the rest. */
export function MemberVerdicts({ members, size = 26, max = 99 }: { members: { profile_id: string; name: string; color: string; verdict: Verdict }[]; size?: number; max?: number }) {
  const list = members.length > max ? [...members].sort((a, b) => WORST[a.verdict] - WORST[b.verdict]) : members;
  return (
    <span className="flex items-center gap-1">
      {members.length > max && <span className="sr-only">{members.map((m) => `${m.name}: ${verdictLabel(m.verdict)}`).join(". ")}</span>}
      {list.slice(0, max).map((m) => (
        <span key={m.profile_id} className="relative rounded-full" title={`${m.name}: ${verdictLabel(m.verdict)}`}>
          <Avatar m={m} size={size} />
          <span aria-hidden className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface ${TONE[m.verdict].bg}`} />
          {members.length <= max && <span className="sr-only">{`${m.name}: ${verdictLabel(m.verdict)}`}</span>}
        </span>
      ))}
      {members.length > max && <span aria-hidden className="text-sm font-bold text-ink-soft">+{members.length - max}</span>}
    </span>
  );
}

/** Filter chip (toggle button). */
export function Chip({ on, onClick, children, dot }: { on: boolean; onClick: () => void; children: ReactNode; dot?: string }) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-3.5 text-[15px] font-semibold ${
        on ? "border-tinta bg-tinta text-white dark:border-azafran dark:bg-azafran dark:text-tinta" : "border-line bg-surface text-ink"}`}>
      {dot && <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${dot}`} />}{children}
    </button>
  );
}

/** Swipe left to delete (with the label for keyboard and screen-reader users as a visible fallback button elsewhere). */
export function SwipeRow({ children, onSwipe, label }: { children: ReactNode; onSwipe: () => void; label: string }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  return (
    <div className="relative overflow-hidden rounded-[18px]">
      {dx !== 0 && (
        <div aria-hidden className="absolute inset-0 flex items-center justify-end gap-2 bg-tomate pr-5 font-semibold text-white">
          <Icon name="trash" size={20} />{label}
        </div>
      )}
      <div style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: start.current ? "none" : "transform .2s" }}
        className="relative touch-pan-y"
        onPointerDown={(e) => { if (e.pointerType !== "mouse") { start.current = { x: e.clientX, y: e.clientY }; moved.current = false; } }}
        onPointerMove={(e) => {
          if (!start.current) return;
          const x = e.clientX - start.current.x;
          if (Math.abs(x) > 10 && Math.abs(x) > Math.abs(e.clientY - start.current.y)) { moved.current = true; setDx(Math.min(0, x)); }
        }}
        onPointerUp={() => { const go = dx < -110; start.current = null; setDx(0); if (go) onSwipe(); }}
        onPointerCancel={() => { start.current = null; setDx(0); }}
        onClickCapture={(e) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; } }}>
        {children}
      </div>
    </div>
  );
}

export const ALLERGENS = ["Gluten", "Crustaceans", "Eggs", "Fish", "Peanuts", "Soy", "Milk", "Nuts", "Celery", "Mustard", "Sesame", "Sulphites", "Lupin", "Molluscs"];

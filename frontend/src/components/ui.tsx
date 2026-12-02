import type { ReactNode } from "react";

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-rule pt-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-xl">{title}</h2>
        {aside && <div className="text-sm text-ink-faint">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export const Mono = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <span className={`font-mono text-[0.85em] ${className}`}>{children}</span>
);

export function Pct({ v }: { v: number }) {
  return <Mono>{(v * 100).toFixed(v >= 0.995 || v === 0 ? 0 : 1)}%</Mono>;
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-8 text-ink-soft" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-rule-strong border-t-ink motion-reduce:animate-none" />
      {label}
    </div>
  );
}

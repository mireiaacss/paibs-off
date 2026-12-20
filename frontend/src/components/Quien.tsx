import { useMemo, useState } from "react";
import { setEating, useStore, type Member } from "../lib/store";
import { groupsOf, inGroup, type WhoCanEat, type WhoRow, type WhoSort } from "../lib/family";
import { memberLine } from "../lib/verdict";
import { t } from "../i18n";
import { Icon } from "./Icons";
import { Avatar, Btn, Sheet } from "./kit";

/** Who's being checked: active people, or everyone when nobody is selected. */
export function useEaters(): Member[] {
  const members = useStore((s) => s.members);
  const active = useStore((s) => s.activeIds);
  return useMemo(() => { const on = members.filter((m) => active.includes(m.id)); return on.length ? on : members; }, [members, active]);
}

/** Overlapping avatars, with "+N" past `max`. */
export function AvatarStack({ people, max = 6, size = 30 }: { people: Pick<Member, "id" | "name" | "color">[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  return (
    <span className="inline-flex items-center" aria-hidden>
      {shown.map((m, i) => <span key={m.id} style={{ marginLeft: i ? -size * 0.3 : 0 }} className="rounded-full ring-2 ring-bg"><Avatar m={m} size={size} /></span>)}
      {people.length > max && (
        <span style={{ marginLeft: -size * 0.3, width: size, height: size }} className="grid place-items-center rounded-full bg-ink text-xs font-bold text-bg ring-2 ring-bg">+{people.length - max}</span>
      )}
    </span>
  );
}

const SORTS: WhoSort[] = ["status", "name", "group"];

/**
 * «¿Quién puede comerlo?»: one answer per person, grouped as
 *   Contiene algo para N (name + reason) · Revisa antes: N · Sin alérgenos detectados para N de M.
 * Readable from 2 to 30 people: the "nothing detected" group collapses past 6, rows can be sorted.
 */
export function QuienPuede({ who, sort, onSort }: { who: WhoCanEat; sort: WhoSort; onSort: (s: WhoSort) => void }) {
  const big = who.total > 6;
  const [openClear, setOpenClear] = useState(!big);
  const hasGroups = [...who.contains, ...who.check, ...who.clear].some((r) => r.m.groups?.length);
  return (
    <section data-testid="quien-puede" aria-labelledby="quien-h" className="card-hard p-4">
      <h2 id="quien-h" className="text-2xl">{t("quien.titulo")}</h2>
      <p className="mt-1 flex flex-wrap items-center gap-2 font-semibold" data-testid="quien-resumen">
        {t("quien.resumen", { n: who.clear.length, total: who.total })}
      </p>
      {who.total > 3 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("quien.ordenar")}>
          <span className="text-sm font-semibold text-ink-soft">{t("quien.ordenar")}</span>
          {SORTS.filter((s) => s !== "group" || hasGroups).map((s) => (
            <button key={s} onClick={() => onSort(s)} aria-pressed={sort === s}
              className={`min-h-11 rounded-full border-2 px-3 text-sm font-semibold ${sort === s ? "border-ink bg-ink text-bg" : "border-line"}`}>{t(`quien.orden_${s}`)}</button>
          ))}
        </div>
      )}

      {who.contains.length > 0 && (
        <Group testid="quien-contiene" tone="bg-tomate text-white" icon="alert" title={t("quien.contiene", { n: who.contains.length })} rows={who.contains} reasons />
      )}
      {who.check.length > 0 && (
        <Group testid="quien-revisa" tone="bg-azafran text-tinta" icon="info" title={t("quien.revisa", { n: who.check.length })} rows={who.check} reasons />
      )}
      {who.clear.length > 0 && (
        <div className="mt-4" data-testid="quien-sin">
          <button onClick={() => setOpenClear(!openClear)} aria-expanded={openClear}
            className="flex min-h-11 w-full items-center gap-3 rounded-2xl bg-oliva px-3 py-2 text-left font-bold text-white">
            <Icon name="check" size={20} />
            <span className="flex-1">{t("quien.sin", { n: who.clear.length, total: who.total })}</span>
            {!openClear && <AvatarStack people={who.clear.map((r) => r.m)} size={26} max={5} />}
            <Icon name="next" size={18} className={`transition-transform motion-reduce:transition-none ${openClear ? "rotate-90" : ""}`} />
          </button>
          {openClear && <Rows rows={who.clear} />}
        </div>
      )}
      <p className="mt-4 text-sm text-ink-soft">{t("quien.aviso")}</p>
    </section>
  );
}

function Group({ testid, tone, icon, title, rows, reasons }: { testid: string; tone: string; icon: "alert" | "info"; title: string; rows: WhoRow[]; reasons?: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="mt-4" data-testid={testid}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={`flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left font-bold ${tone}`}>
        <Icon name={icon} size={20} /><span className="flex-1">{title}</span>
        <Icon name="next" size={18} className={`transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />
      </button>
      {open && <Rows rows={rows} reasons={reasons} />}
    </div>
  );
}

function Rows({ rows, reasons }: { rows: WhoRow[]; reasons?: boolean }) {
  return (
    <ul className="mt-1 divide-y-2 divide-line">
      {rows.map(({ m, v }) => (
        <li key={m.id} data-testid="quien-persona" data-name={m.name} className="flex items-start gap-3 py-2.5">
          <Avatar m={m} size={34} />
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-tight">{m.name}
              {m.groups?.[0] && <span className="ml-2 rounded-full border-2 border-line px-2 py-0.5 align-middle text-xs font-semibold text-ink-soft">{m.groups[0]}</span>}
            </p>
            {reasons && <p className="text-[15px] leading-snug">{memberLine(v)}{m.severity && [...v.contains, ...v.may_contain].some((a) => m.severity[a] === "anaphylaxis") ? ` · ${t("quien.anafilaxia")}` : ""}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** «¿Quién come hoy?»: everyone, one group, or a hand-picked set, in one tap. */
export function QuienCome({ dark = false }: { dark?: boolean }) {
  const members = useStore((s) => s.members);
  const active = useStore((s) => s.activeIds);
  const [pick, setPick] = useState(false);
  if (members.length < 2) return null;
  const groups = groupsOf(members);
  const on = members.filter((m) => active.includes(m.id));
  const everyone = on.length === 0 || on.length === members.length;
  const groupOn = (g: string) => !everyone && on.length > 0 && members.every((m) => inGroup(m, g) === active.includes(m.id));
  const custom = !everyone && !groups.some(groupOn);
  const chip = (sel: boolean) => `min-h-11 shrink-0 rounded-full border-2 px-3.5 text-[15px] font-semibold ${
    sel ? (dark ? "border-azafran bg-azafran text-tinta" : "border-ink bg-ink text-bg") : dark ? "border-white/35 text-white" : "border-line"}`;
  return (
    <div data-testid="quien-come">
      <p className={`text-sm font-semibold ${dark ? "text-white/80" : "text-ink-soft"}`}>{t("quien.come_hoy")}</p>
      <div className="no-scrollbar -mx-5 mt-1.5 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label={t("quien.come_hoy")}>
        <button className={chip(everyone)} aria-pressed={everyone} onClick={() => setEating(members.map((m) => m.id))}>{t("quien.todos", { n: members.length })}</button>
        {groups.map((g) => {
          const n = members.filter((m) => inGroup(m, g)).length;
          return <button key={g} className={chip(groupOn(g))} aria-pressed={groupOn(g)} onClick={() => setEating(members.filter((m) => inGroup(m, g)).map((m) => m.id))}>{g} ({n})</button>;
        })}
        <button className={chip(custom)} aria-pressed={custom} onClick={() => setPick(true)}>{custom ? t("quien.elegidos", { n: on.length }) : t("quien.elegir")}</button>
      </div>
      <Sheet open={pick} onClose={() => setPick(false)} title={t("quien.come_hoy")}>
        <ul className="space-y-1">
          {members.map((m) => {
            const sel = everyone || active.includes(m.id);
            return (
              <li key={m.id}>
                <label className="flex min-h-12 items-center gap-3 rounded-2xl px-2">
                  <input type="checkbox" className="h-6 w-6 accent-current" checked={sel}
                    onChange={() => setEating(sel ? (everyone ? members : on).filter((x) => x.id !== m.id).map((x) => x.id) : [...on.map((x) => x.id), m.id])} />
                  <Avatar m={m} size={32} /><span className="flex-1 font-semibold">{m.name}</span>
                  {m.groups?.[0] && <span className="text-sm text-ink-soft">{m.groups.join(", ")}</span>}
                </label>
              </li>
            );
          })}
        </ul>
        <Btn className="mt-4 w-full" onClick={() => setPick(false)}>{t("comun.listo")}</Btn>
      </Sheet>
    </div>
  );
}

import { useMemo, useState } from "react";
import { go } from "../lib/router";
import { togglePantry, useStore, type ScanRecord } from "../lib/store";
import { rescan } from "../lib/scan";
import { memberLine, memberVerdictFor, TONE, VERDICTS } from "../lib/verdict";
import { fmtAgo, t, tn } from "../i18n";
import type { Key } from "../i18n/es";
import type { Verdict } from "../types";
import { Icon } from "../components/Icons";
import { Avatar, Btn, Empty, PageHeader, ProductThumb, toast } from "../components/kit";
import { ArtPantry } from "../components/Art";

/**
 * Saved products, grouped by the verdict for one family member at a time.
 * The clear group is "Sin alérgenos detectados para Lucía" — never "safe".
 */
export default function Despensa() {
  const pantry = useStore((s) => s.pantry);
  const history = useStore((s) => s.history);
  const members = useStore((s) => s.members);
  const [who, setWho] = useState<string | null>(members[0]?.id ?? null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const member = members.find((m) => m.id === who) ?? members[0];

  // the newest scan of each saved barcode
  const items = useMemo(() => pantry.map((code) => history.find((h) => h.result.product?.found && h.result.product.barcode === code))
    .filter((r): r is ScanRecord => !!r?.result.verdict), [pantry, history]);

  const verdictOf = (r: ScanRecord): Verdict => (member ? memberVerdictFor(r.result, member.id)?.verdict : undefined) ?? r.result.verdict!.overall;
  const groups = VERDICTS.map((v) => ({ v, items: items.filter((r) => verdictOf(r) === v) })).filter((g) => g.items.length);

  const checkAll = async () => {
    setProgress({ done: 0, total: items.length });
    let changed = 0, failed = 0;
    for (const [i, r] of items.entries()) {
      const before = verdictOf(r);
      const out = await rescan(r);
      if (out.kind === "ok") { if (out.record.result.verdict && verdictOfRecord(out.record, member?.id) !== before) changed++; }
      else failed++;
      setProgress({ done: i + 1, total: items.length });
    }
    setProgress(null);
    toast(changed ? tn("despensa.cambiados", changed) : t("despensa.sin_cambios"), changed ? "warn" : "ok");
    if (failed) toast(tn("despensa.fallidos", failed), "danger");
  };

  if (!items.length) {
    return (
      <>
        <PageHeader title={t("despensa.titulo")} />
        <Empty art={<ArtPantry />} title={t("despensa.vacia_titulo")} text={t("despensa.vacia_texto")}
          action={<button onClick={() => go("historial")} className="min-h-12 rounded-2xl bg-tinta px-6 font-display text-lg font-extrabold text-white dark:bg-azafran dark:text-tinta">{t("historial.titulo")}</button>} />
      </>
    );
  }

  return (
    <div>
      <PageHeader title={t("despensa.titulo")} sub={tn("despensa.n_guardados", items.length)} />

      {members.length > 0 && (
        <div role="tablist" aria-label={t("despensa.ver_para")} className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
          {members.map((m) => {
            const on = member?.id === m.id;
            return (
              <button key={m.id} role="tab" aria-selected={on} onClick={() => setWho(m.id)}
                className={`flex min-h-12 shrink-0 items-center gap-2 rounded-full border-2 py-1 pl-1 pr-4 font-display text-lg font-extrabold tracking-tight ${on ? "text-white" : "border-line bg-surface"}`}
                style={on ? { background: m.color, borderColor: m.color } : undefined}>
                <Avatar m={m} size={34} inverse={on} />{m.name}
              </button>
            );
          })}
        </div>
      )}

      {groups.map((g) => (
        <section key={g.v} className="mt-6">
          <h2 className="mb-3 flex items-center gap-2 text-xl">
            <span aria-hidden className={`h-4 w-4 shrink-0 rounded-full ${TONE[g.v].bg}`} />
            {member ? t(`despensa.grupo.${g.v}` as Key, { nombre: member.name }) : t(`veredicto.${g.v}` as Key)}
            <span className="font-sans text-base font-semibold text-ink-soft">{g.items.length}</span>
          </h2>
          <ul className="space-y-2">
            {g.items.map((r) => {
              const p = r.result.product!;
              const mv = member ? memberVerdictFor(r.result, member.id) : undefined;
              return (
                <li key={r.id} className="flex items-center gap-2 rounded-[18px] border-2 border-l-[7px] border-line bg-surface p-2" style={{ borderLeftColor: TONE[g.v].hex }}>
                  <button onClick={() => go(`resultado/${r.id}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <ProductThumb src={p.image_url} size={52} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{p.product_name}</span>
                      <span className="block truncate text-sm text-ink-soft">{mv ? memberLine(mv) : p.brands}</span>
                      <span className="block text-xs text-ink-soft">{t("despensa.comprobado", { cuando: fmtAgo(r.at) })}</span>
                    </span>
                  </button>
                  <button onClick={() => { togglePantry(p.barcode); toast(t("despensa.quitado"), "ok", { label: t("comun.deshacer"), run: () => togglePantry(p.barcode) }); }}
                    aria-label={t("despensa.quitar", { producto: p.product_name ?? p.barcode })} className="grid h-11 w-11 shrink-0 place-items-center rounded-full">
                    <Icon name="bookmarkFill" size={22} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <div className="card-hard mt-8 p-4">
        <p className="font-display text-lg font-extrabold tracking-tight">{t("despensa.recetas_cambian")}</p>
        <p className="mt-1 text-sm text-ink-soft">{t("despensa.recetas_texto")}</p>
        <Btn onClick={checkAll} icon="refresh" className="mt-3 w-full" disabled={!!progress}>
          {progress ? t("despensa.comprobando", { hecho: progress.done, total: progress.total }) : t("despensa.comprobar_todo")}
        </Btn>
      </div>
    </div>
  );
}

const verdictOfRecord = (r: ScanRecord, memberId?: string) =>
  (memberId ? memberVerdictFor(r.result, memberId)?.verdict : undefined) ?? r.result.verdict!.overall;

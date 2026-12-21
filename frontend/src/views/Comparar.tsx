import { useMemo, useState, type ReactNode } from "react";
import { go } from "../lib/router";
import { useStore, type ScanRecord } from "../lib/store";
import { familyVerdicts, overall, verdictFor } from "../lib/family";
import { fmtNum, t } from "../i18n";
import type { Key } from "../i18n/es";
import { AllergenIcon, Icon } from "../components/Icons";
import { Avatar, NovaBadge, NutriScore, PageHeader, ProductThumb, Sheet, VerdictPill } from "../components/kit";

/** Two scanned products side by side. Facts only: we never call one of them "better" on allergens. */
export default function Comparar({ a, b }: { a?: string; b?: string }) {
  const history = useStore((s) => s.history);
  const members = useStore((s) => s.members);
  const sensitivity = useStore((s) => s.settings.sensitivity);
  const worst = (r: ScanRecord) => overall(familyVerdicts(r.result, members, sensitivity));
  const [picking, setPicking] = useState<0 | 1 | null>(null);
  const ids = [a && a !== "-" ? a : undefined, b && b !== "-" ? b : undefined];
  const recs = ids.map((id) => history.find((h) => h.id === id));

  const choose = (slot: 0 | 1, id: string) => {
    const next = [...ids]; next[slot] = id;
    go(`comparar/${next[0] ?? "-"}/${next[1] ?? "-"}`, { replace: true });
    setPicking(null);
  };

  // unique products, newest first
  const options = useMemo(() => {
    const seen = new Set<string>();
    return history.filter((h) => {
      const code = h.result.product?.found ? h.result.product.barcode : null;
      if (!code || seen.has(code) || !h.result.verdict) return false;
      seen.add(code); return true;
    });
  }, [history]);

  const [ra, rb] = recs;
  const both = ra && rb;
  const nut = (r: ScanRecord | undefined, k: string) => r?.result.product?.nutrition?.[k];

  return (
    <div>
      <PageHeader title={t("comparar.titulo")} sub={t("comparar.subtitulo")} />

      <div className="mt-4 grid grid-cols-2 gap-3">
        {[0, 1].map((slot) => {
          const r = recs[slot];
          const p = r?.result.product;
          return r && p ? (
            <div key={slot} className="card-hard flex flex-col p-3">
              <ProductThumb src={p.image_url} size={84} className="mx-auto" />
              <p className="mt-2 line-clamp-2 font-display text-[17px] font-extrabold leading-tight tracking-tight">{p.product_name}</p>
              <p className="truncate text-sm text-ink-soft">{p.brands?.split(",")[0]}</p>
              <button onClick={() => setPicking(slot as 0 | 1)} className="mt-auto min-h-11 pt-1 text-left text-sm font-semibold underline decoration-2 underline-offset-4">{t("comparar.cambiar")}</button>
            </div>
          ) : (
            <button key={slot} onClick={() => setPicking(slot as 0 | 1)}
              className="grid min-h-[190px] place-items-center rounded-[22px] border-[2.5px] border-dashed border-line p-3 text-center text-ink-soft">
              <span className="flex flex-col items-center gap-2 font-semibold"><Icon name="plus" size={30} />{t("comparar.elegir")}</span>
            </button>
          );
        })}
      </div>

      {both && (
        <div className="mt-6 space-y-5">
          <Row label={t("comparar.resultado")}>{[ra, rb].map((r) => <VerdictPill key={r.id} v={worst(r)} short />)}</Row>
          {members.map((m) => (
            <Row key={m.id} label={<span className="flex items-center gap-2"><Avatar m={m} size={22} />{m.name}</span>}>
              {[ra, rb].map((r, col) => {
                const mv = verdictFor(r.result, m, sensitivity);
                return (
                  <span key={r.id} className="space-y-1">
                    <span data-testid={`cmp-${m.id}-${col}`}><VerdictPill v={mv.verdict} short /></span>
                    <span className="flex flex-wrap gap-1">
                      {[...mv.contains, ...mv.may_contain].map((al) => <AllergenIcon key={al} allergen={al} size={20} title={t(`alergeno.${al}` as Key)} />)}
                    </span>
                  </span>
                );
              })}
            </Row>
          ))}
          <Row label={t("comparar.alergenos")}>
            {[ra, rb].map((r) => {
              const f = r.result.report?.findings ?? [];
              return (
                <span key={r.id} className="text-[15px]">
                  {f.length ? f.map((x) => t(`alergeno.${x.allergen}` as Key) + (x.section === "may_contain" ? "*" : "")).join(", ") : t("comparar.ninguno")}
                </span>
              );
            })}
          </Row>
          <Row label={t("comparar.aditivos")}>
            {[ra, rb].map((r) => {
              const ad = r.result.additives ?? [];
              const att = ad.filter((x) => x.attention === "attention").length;
              return <span key={r.id} className="text-[15px]"><b className="display text-2xl">{ad.length}</b>{att > 0 && <span className="ml-1 text-sm">{t("comparar.con_ojo", { n: att })}</span>}</span>;
            })}
          </Row>
          <Row label={t("comparar.nutriscore_nova")}>
            {[ra, rb].map((r) => (
              <span key={r.id} className="flex items-center gap-2">
                <NutriScore grade={r.result.product?.nutriscore_grade} />
                <NovaBadge group={r.result.nova?.group ?? r.result.product?.nova_group} />
                {!r.result.product?.nutriscore_grade && !r.result.nova?.group && <span className="text-sm text-ink-soft">{t("comparar.sin_dato")}</span>}
              </span>
            ))}
          </Row>
          {(["sugars", "salt", "saturated_fat"] as const).map((k) => {
            const [x, y] = [nut(ra, k), nut(rb, k)];
            const low = x != null && y != null && x !== y ? (x < y ? 0 : 1) : null;
            return (
              <Row key={k} label={`${t(`nutricion.${k}` as Key)} ${t("comparar.por_100")}`}>
                {[x, y].map((v, i) => (
                  <span key={i} className="flex items-baseline gap-1.5">
                    {v != null ? <b className="display text-2xl">{fmtNum(v, 1)} g</b> : <span className="text-sm text-ink-soft">{t("comparar.sin_dato")}</span>}
                    {low === i && <span className="rounded-full bg-oliva px-2 py-0.5 text-xs font-bold text-white">{t("comparar.menos")}</span>}
                  </span>
                ))}
              </Row>
            );
          })}
          <p className="text-sm text-ink-soft">{t("comparar.nota")}</p>
        </div>
      )}

      <Sheet open={picking !== null} onClose={() => setPicking(null)} title={t("comparar.elegir")}>
        {options.length === 0 ? <p className="text-ink-soft">{t("comparar.sin_productos")}</p> : (
          <ul className="space-y-2">
            {options.map((r) => (
              <li key={r.id}>
                <button onClick={() => choose(picking ?? 0, r.id)} disabled={ids.includes(r.id)}
                  className="flex w-full items-center gap-3 rounded-[18px] border-2 border-line bg-surface p-2 text-left">
                  <ProductThumb src={r.result.product?.image_url} size={48} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{r.result.product?.product_name}</span>
                  <VerdictPill v={worst(r)} short />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode[] }) {
  return (
    <div className="border-t-2 border-line pt-3">
      <p className="mb-2 text-sm font-bold text-ink-soft">{label}</p>
      <div className="grid grid-cols-2 gap-3">{children.map((c, i) => <div key={i}>{c}</div>)}</div>
    </div>
  );
}

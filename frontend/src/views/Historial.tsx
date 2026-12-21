import { useMemo, useState } from "react";
import { go } from "../lib/router";
import { removeScan, restoreScan, useStore, type ScanRecord } from "../lib/store";
import { rescan } from "../lib/scan";
import { TONE, VERDICTS } from "../lib/verdict";
import { recordVerdict, verdictFor } from "../lib/family";
import { useEaters } from "../components/Quien";
import { fmtAgo, fmtDate, t, tn } from "../i18n";
import type { Key } from "../i18n/es";
import type { MemberVerdict, Verdict } from "../types";
import { Icon } from "../components/Icons";
import { Chip, Empty, errorText, MemberVerdicts, PageHeader, ProductThumb, SwipeRow, toast, VerdictPill } from "../components/kit";
import { ArtHistory } from "../components/Art";

type Range = "todo" | "hoy" | "semana" | "mes";
const RANGE_MS: Record<Range, number> = { todo: Infinity, hoy: 0, semana: 7 * 86400_000, mes: 30 * 86400_000 };

function dayLabel(ts: number) {
  const d = new Date(ts); const today = new Date();
  const diff = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400_000);
  if (diff === 0) return t("historial.hoy");
  if (diff === 1) return t("historial.ayer");
  return fmtDate(ts, { weekday: "long", day: "numeric", month: "long" });
}

export default function Historial() {
  const history = useStore((s) => s.history);
  const members = useStore((s) => s.members);
  const [who, setWho] = useState<string>("todos");
  const [verdict, setVerdict] = useState<Verdict | "todos">("todos");
  const [range, setRange] = useState<Range>("todo");
  const [q, setQ] = useState("");

  const eaters = useEaters();
  const sensitivity = useStore((s) => s.settings.sensitivity);
  // same per-person verdicts as the result screen: the person picked, else whoever is eating today
  const verdictOf = (r: ScanRecord): Verdict => {
    const m = who !== "todos" ? members.find((x) => x.id === who) : undefined;
    return m ? verdictFor(r.result, m, sensitivity).verdict : recordVerdict(r.result, eaters, sensitivity).overall;
  };

  const list = useMemo(() => {
    const now = Date.now();
    const startToday = new Date(new Date().toDateString()).getTime();
    const needle = q.trim().toLocaleLowerCase();
    return history.filter((r) => {
      if (!r.result.verdict) return false;
      if (verdict !== "todos" && verdictOf(r) !== verdict) return false;
      if (range === "hoy" ? r.at < startToday : now - r.at > RANGE_MS[range]) return false;
      if (needle) {
        const p = r.result.product;
        const hay = `${p?.product_name ?? ""} ${p?.brands ?? ""} ${p?.barcode ?? ""}`.toLocaleLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, who, verdict, range, q, eaters, sensitivity]);

  const groups = useMemo(() => {
    const out: { label: string; items: ScanRecord[] }[] = [];
    for (const r of list) {
      const label = dayLabel(r.at);
      if (out.at(-1)?.label === label) out.at(-1)!.items.push(r); else out.push({ label, items: [r] });
    }
    return out;
  }, [list]);

  const filtered = who !== "todos" || verdict !== "todos" || range !== "todo" || q !== "";
  const clear = () => { setWho("todos"); setVerdict("todos"); setRange("todo"); setQ(""); };

  if (!history.length) {
    return (
      <>
        <PageHeader title={t("historial.titulo")} />
        <Empty art={<ArtHistory />} title={t("historial.vacio_titulo")} text={t("historial.vacio_texto")}
          action={<button onClick={() => go("escanear")} className="min-h-12 rounded-2xl bg-tomate px-6 font-display text-lg font-extrabold text-white">{t("atajo.codigo")}</button>} />
      </>
    );
  }

  return (
    <div>
      <PageHeader title={t("historial.titulo")} sub={tn("historial.n_escaneos", list.length)} />

      <label className="relative mt-3 block">
        <span className="sr-only">{t("historial.buscar")}</span>
        <Icon name="explore" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("historial.buscar")}
          className="min-h-12 w-full rounded-2xl border-2 border-line bg-surface pl-11 pr-4 placeholder:text-ink-soft" />
      </label>

      <div className="mt-3 space-y-2">
        {members.length > 0 && (
          <div role="group" aria-label={t("historial.filtro_persona")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            <Chip on={who === "todos"} onClick={() => setWho("todos")}>{t("historial.toda_familia")}</Chip>
            {members.map((m) => (
              <Chip key={m.id} on={who === m.id} onClick={() => setWho(who === m.id ? "todos" : m.id)}>
                <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: m.color }} />{m.name}
              </Chip>
            ))}
          </div>
        )}
        <div role="group" aria-label={t("historial.filtro_veredicto")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          <Chip on={verdict === "todos"} onClick={() => setVerdict("todos")}>{t("comun.todos")}</Chip>
          {VERDICTS.map((v) => (
            <Chip key={v} on={verdict === v} onClick={() => setVerdict(verdict === v ? "todos" : v)} dot={TONE[v].bg}>{t(`veredicto.corto.${v}` as Key)}</Chip>
          ))}
        </div>
        <div role="group" aria-label={t("historial.filtro_fecha")} className="grid grid-cols-4 gap-1 rounded-2xl border-2 border-line bg-surface p-1">
          {(["todo", "hoy", "semana", "mes"] as Range[]).map((r) => (
            <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}
              className={`min-h-10 rounded-xl text-sm font-semibold ${range === r ? "bg-tinta text-white dark:bg-azafran dark:text-tinta" : ""}`}>
              {t(`historial.rango_${r}` as Key)}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <Empty art={<ArtHistory />} title={t("historial.sin_resultados")} text={t("historial.sin_resultados_texto")}
          action={<button onClick={clear} className="min-h-12 rounded-2xl border-2 border-ink px-5 font-semibold">{t("historial.quitar_filtros")}</button>} />
      ) : (
        <div className="mt-2">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="mb-2 mt-6 text-lg first-letter:uppercase">{g.label}</h2>
              <ul className="space-y-2">
                {g.items.map((r) => <Row key={r.id} r={r} v={verdictOf(r)} people={recordVerdict(r.result, eaters, sensitivity).members} />)}
              </ul>
            </section>
          ))}
          {filtered && <div className="mt-6 text-center"><button onClick={clear} className="min-h-11 font-semibold underline decoration-2 underline-offset-4">{t("historial.quitar_filtros")}</button></div>}
          <p className="mt-6 text-center text-sm text-ink-soft">{t("historial.desliza")}</p>
        </div>
      )}
    </div>
  );
}

function Row({ r, v, people }: { r: ScanRecord; v: Verdict; people: MemberVerdict[] }) {
  const [busy, setBusy] = useState(false);
  const p = r.result.product?.found ? r.result.product : null;
  const title = p?.product_name || (r.mode === "photo" ? t("historial.foto_etiqueta") : t("historial.texto_escrito"));
  const del = () => {
    removeScan(r.id);
    toast(t("historial.borrado"), "ok", { label: t("comun.deshacer"), run: () => restoreScan(r) });
  };
  const again = async () => {
    setBusy(true);
    const out = await rescan(r);
    setBusy(false);
    if (out.kind === "ok") go(`resultado/${out.record.id}?reveal=1`);
    else toast(out.kind === "error" ? errorText(out.error) : t("error.generico"), "danger");
  };
  return (
    <li>
      <SwipeRow onSwipe={del} label={t("comun.borrar")}>
        <div className="flex items-center gap-2 rounded-[18px] border-2 border-line bg-surface p-2">
          <button onClick={() => go(`resultado/${r.id}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <ProductThumb src={p?.image_url} size={56} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{title}</span>
              <span className="block truncate text-sm text-ink-soft">{[p?.brands?.split(",")[0], fmtAgo(r.at)].filter(Boolean).join(" · ")}</span>
              <span className="mt-1.5 flex items-center gap-2">
                <VerdictPill v={v} short />
                <MemberVerdicts members={people} size={22} max={6} />
              </span>
            </span>
          </button>
          <button onClick={again} disabled={busy} aria-label={t("historial.volver_comprobar", { producto: title })} title={t("historial.volver_comprobar", { producto: title })}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-line">
            <Icon name="refresh" size={20} className={busy ? "animate-spin motion-reduce:animate-none" : ""} />
          </button>
        </div>
      </SwipeRow>
    </li>
  );
}

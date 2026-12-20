import { useEffect, useMemo, useState } from "react";
import { go, useRoute } from "../lib/router";
import { useStore } from "../lib/store";
import { api } from "../lib/api";
import { runScan } from "../lib/scan";
import { allergenName } from "../lib/verdict";
import { fmtList, fmtNum, getLang, t } from "../i18n";
import type { Key } from "../i18n/es";
import { AllergenIcon, Icon } from "../components/Icons";
import { Avatar, Empty, errorText, ListSkeleton, NovaBadge, NutriScore, PageHeader, ProductThumb, Switch, toast } from "../components/kit";
import { ArtExplore } from "../components/Art";

interface Category { tag: string; name_es: string; name_en: string; n: number }
interface Item {
  barcode: string; name: string; brand: string; image_url: string; nutriscore_grade: string; nova_group: number | null;
  quantity: string; contains: string[]; may: string[]; unclear: string[]; readable: boolean;
}
interface Page { status: string; total: number; hidden_found: number; hidden_unreadable: number; pool: number; items: Item[]; index: { products: number } }
type Sort = "nutri" | "nova" | "popular";
const TILE = ["bg-tomate text-white", "bg-azafran text-tinta", "bg-oliva text-white", "bg-chrome text-white"];

export default function Explorar() {
  const route = useRoute();
  const cat = route.query.get("cat") ?? "";
  const q = route.query.get("q") ?? "";
  const members = useStore((s) => s.members);
  const [who, setWho] = useState<string[]>(() => members.map((m) => m.id));
  const [familyOnly, setFamilyOnly] = useState(true);
  const [sort, setSort] = useState<Sort>("nutri");
  const [cats, setCats] = useState<Category[] | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [limit, setLimit] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(q);
  const chosen = members.filter((m) => who.includes(m.id));
  const avoid = useMemo(() => [...new Set(chosen.flatMap((m) => m.allergens))], [chosen]);
  const exclusions = useMemo(() => [...new Set(chosen.flatMap((m) => m.custom_exclusions))], [chosen]);
  const catName = (c?: Category) => (c ? (getLang() === "es" ? c.name_es : c.name_en) : "");

  useEffect(() => { api.get<Category[]>("/api/explore/categories").then(setCats).catch((e) => setError(errorText(e))); }, []);
  useEffect(() => {
    if (!cat && !q) { setPage(null); return; }
    let cancelled = false;
    setPage(null); setError(null);
    const params = new URLSearchParams({ sort, limit: String(limit), family: familyOnly ? "1" : "0", avoid: avoid.join(","), exclusions: exclusions.join("|") });
    if (cat) params.set("category", cat);
    if (q) params.set("q", q);
    api.get<Page>(`/api/explore?${params}`).then((p) => !cancelled && setPage(p)).catch((e) => !cancelled && setError(errorText(e)));
    return () => { cancelled = true; };
  }, [cat, q, sort, limit, familyOnly, avoid.join(","), exclusions.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (params: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    setLimit(30);
    go(`explorar${p.toString() ? `?${p}` : ""}`);
  };
  const current = cats?.find((c) => c.tag === cat);
  const names = fmtList(chosen.map((m) => m.name));

  return (
    <div>
      <PageHeader title={current ? catName(current) : q ? t("explorar.resultados_de", { q }) : t("explorar.titulo")}
        sub={!cat && !q ? t("explorar.subtitulo") : undefined}
        action={(cat || q) ? <button onClick={() => { setSearch(""); open({}); }} aria-label={t("comun.volver")} className="mb-1 grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-line"><Icon name="close" /></button> : undefined} />

      <form onSubmit={(e) => { e.preventDefault(); open({ q: search.trim(), cat }); }} className="relative mt-3" role="search">
        <label htmlFor="ex-q" className="sr-only">{t("explorar.buscar")}</label>
        <Icon name="explore" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input id="ex-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={current ? t("explorar.buscar_en", { cat: catName(current) }) : t("explorar.buscar")}
          className="min-h-12 w-full rounded-2xl border-2 border-line bg-surface pl-11 pr-4 placeholder:text-ink-soft" />
      </form>

      {members.length > 0 && (
        <div className="mt-3 rounded-[20px] border-2 border-line bg-surface px-4 py-2">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pt-1" role="group" aria-label={t("explorar.para_quien")}>
            {members.map((m) => {
              const on = who.includes(m.id);
              return (
                <button key={m.id} aria-pressed={on} onClick={() => setWho(on ? who.filter((x) => x !== m.id) : [...who, m.id])}
                  className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border-2 py-1 pl-1 pr-3 font-semibold ${on ? "border-ink" : "border-line text-ink-soft line-through opacity-70"}`}>
                  <Avatar m={m} size={28} />{m.name}
                </button>
              );
            })}
          </div>
          <Switch checked={familyOnly} onChange={setFamilyOnly} label={t("explorar.solo_sin")}
            hint={!avoid.length ? t("explorar.sin_alergenos_marcados") : !familyOnly ? t("explorar.mostrando_todo") : t("explorar.solo_sin_texto", { lista: fmtList(avoid.map((a) => allergenName(a).toLocaleLowerCase())) })} />
        </div>
      )}

      {error && <p role="alert" className="mt-4 rounded-2xl bg-tomate p-4 font-semibold text-white">{error}</p>}

      {!cat && !q && (
        cats ? (
          <ul className="mt-5 grid grid-cols-2 gap-2.5">
            {cats.map((c, i) => (
              <li key={c.tag}>
                <button onClick={() => open({ cat: c.tag })}
                  className={`press flex min-h-[92px] w-full flex-col justify-between rounded-[20px] border-[2.5px] border-tinta p-3 text-left shadow-[3px_3px_0_#24122B] ${TILE[i % TILE.length]}`}>
                  <span className="font-display text-[19px] font-extrabold leading-tight tracking-tight">{catName(c)}</span>
                  <span className="text-sm font-semibold opacity-90">{t("explorar.n_productos", { n: fmtNum(c.n) })}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : !error && <div className="mt-5"><ListSkeleton rows={5} /></div>
      )}

      {(cat || q) && (
        <>
          <div role="group" aria-label={t("explorar.ordenar")} className="mt-4 grid grid-cols-3 gap-1 rounded-2xl border-2 border-line bg-surface p-1">
            {(["nutri", "nova", "popular"] as Sort[]).map((s) => (
              <button key={s} aria-pressed={sort === s} onClick={() => setSort(s)}
                className={`min-h-10 rounded-xl text-sm font-semibold ${sort === s ? "bg-tinta text-white dark:bg-azafran dark:text-tinta" : ""}`}>{t(`explorar.orden_${s}` as Key)}</button>
            ))}
          </div>
          {!page ? <div className="mt-4"><ListSkeleton rows={6} /></div> : (
            <>
              <p className="mt-4 text-[15px]" aria-live="polite" data-testid="explore-total" data-n={page.total}>
                {familyOnly && avoid.length
                  ? <>{t("explorar.resumen_familia", { n: fmtNum(page.total), de: fmtNum(page.pool), quien: names })}{page.hidden_found + page.hidden_unreadable > 0 && <span className="text-ink-soft"> {t("explorar.ocultos", { n: fmtNum(page.hidden_found + page.hidden_unreadable) })}</span>}</>
                  : t("explorar.resumen", { n: fmtNum(page.total) })}
              </p>
              {page.items.length === 0 ? (
                <Empty art={<ArtExplore />} title={t("explorar.nada_titulo")} text={familyOnly ? t("explorar.nada_familia") : t("explorar.nada")} />
              ) : (
                <ul className="mt-3 space-y-2">
                  {page.items.map((it) => <ExploreRow key={it.barcode} it={it} avoid={avoid} />)}
                </ul>
              )}
              {page.total > page.items.length && (
                <button onClick={() => setLimit(limit + 30)} className="mt-4 min-h-12 w-full rounded-2xl border-2 border-ink font-semibold">{t("explorar.mas")}</button>
              )}
              <p className="mt-5 text-sm text-ink-soft">{t("explorar.nota")}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ExploreRow({ it, avoid }: { it: Item; avoid: string[] }) {
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    const out = await runScan({ barcode: it.barcode });
    setBusy(false);
    if (out.kind === "ok") go(`resultado/${out.record.id}?reveal=1`);
    else toast(out.kind === "error" ? errorText(out.error) : t("error.generico"), "danger");
  };
  const hits = [...it.contains.filter((a) => avoid.includes(a)).map((a) => ({ a, c: true })),
                ...it.may.filter((a) => avoid.includes(a) && !it.contains.includes(a)).map((a) => ({ a, c: false }))];
  return (
    <li data-testid="explore-item">
      <button onClick={check} disabled={busy} className="flex w-full items-center gap-3 rounded-[18px] border-2 border-line bg-surface p-2 pr-3 text-left">
        <ProductThumb src={it.image_url} size={60} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{it.name}</span>
          <span className="block truncate text-sm text-ink-soft">{[it.brand, it.quantity].filter(Boolean).join(" · ")}</span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <NutriScore grade={it.nutriscore_grade} size="sm" /><NovaBadge group={it.nova_group} size="sm" />
            {hits.map(({ a, c }) => (
              <span key={a} className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-1 pr-2 text-xs font-bold ${c ? "bg-tomate text-white" : "bg-azafran text-tinta"}`}>
                <AllergenIcon allergen={a} size={14} />{allergenName(a)}
              </span>
            ))}
          </span>
        </span>
        <span className="shrink-0 text-xs font-semibold text-ink-soft">{busy ? t("comun.cargando") : <Icon name="next" size={20} />}</span>
      </button>
    </li>
  );
}

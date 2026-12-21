import { useStore } from "../lib/store";
import { refreshFeed, useAlerts } from "../lib/alerts";
import { AlertItem } from "../components/AlertItem";
import { allergenName } from "../lib/verdict";
import { fmtDate, t } from "../i18n";
import { AllergenIcon, Icon } from "../components/Icons";
import { Empty, PageHeader, SectionTitle } from "../components/kit";
import { ArtAlerts } from "../components/Art";
import type { AesanAlert } from "../types";

const longDate = (iso?: string | null) => (iso ? fmtDate(Date.parse(iso), { day: "numeric", month: "long", year: "numeric" }) : "");

/**
 * 1. Alerts for your products (AESAN matches + changed records).
 * 2. The latest AESAN allergen alerts, always shown and dated (live, else the saved copy shipped with
 *    the app), with matches and the family's allergens highlighted.
 */
export default function Alertas() {
  const { alerts, feed, loading, matchedUrls } = useAlerts();
  const hasScans = useStore((s) => s.history.length > 0);
  const familyAllergens = useStore((s) => s.members.flatMap((m) => m.allergens).join("|"));
  const mine = new Set(familyAllergens.split("|").filter(Boolean));
  const latest = [...feed.alerts].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const live = feed.source === "live";

  return (
    <div>
      <PageHeader title={t("alertas.titulo")} sub={t("alertas.subtitulo")} />

      <SectionTitle>{t("alertas.para_tus_productos")}</SectionTitle>
      {alerts.length === 0 ? (
        <Empty art={<ArtAlerts />} title={t("alertas.ninguna_titulo")} text={hasScans ? t("alertas.ninguna_texto") : t("alertas.ninguna_sin_escaneos")} />
      ) : (
        <ul className="space-y-3">{alerts.map((a) => <AlertItem key={a.id} a={a} />)}</ul>
      )}

      <section data-testid="aesan-latest" className="mt-8">
        <h2 className="text-2xl">{t("alertas.ultimas")}</h2>
        <p className="mt-1 text-[15px] text-ink-soft">{t("alertas.ultimas_texto")}</p>
        <p className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${live ? "bg-oliva text-white" : "bg-azafran text-tinta"}`}>
          <Icon name={live ? "check" : "info"} size={16} />
          {live ? t("alertas.consultado", { fecha: longDate(feed.fetched_at) }) : t("alertas.copia_fecha", { fecha: longDate(feed.snapshot_of) })}
        </p>
        <ul className="mt-3 space-y-2">
          {latest.map((a) => <LatestItem key={a.id} a={a} matched={matchedUrls.has(a.url)} mine={mine} />)}
        </ul>
      </section>

      <div className="mt-8 rounded-[18px] bg-surface p-4 text-sm text-ink-soft">
        <p>{t("alertas.privacidad")}</p>
        <div className="mt-2 flex flex-wrap gap-x-4">
          <button onClick={() => refreshFeed(true)} disabled={loading} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline decoration-2 underline-offset-4">
            <Icon name="refresh" size={18} className={loading ? "animate-spin motion-reduce:animate-none" : ""} />{t("alertas.actualizar")}
          </button>
          <a href={feed.list_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-2 underline-offset-4">{t("alertas.ver_listado")}</a>
        </div>
      </div>
    </div>
  );
}

function LatestItem({ a, matched, mine }: { a: AesanAlert; matched: boolean; mine: Set<string> }) {
  const forFamily = a.allergens.some((x) => mine.has(x));
  const withdrawn = a.kind === "withdrawn";
  const frame = matched ? "border-tomate bg-tomate-tint" : forFamily && !withdrawn ? "border-azafran bg-surface" : "border-line bg-surface";
  return (
    <li data-testid="aesan-item" className={`rounded-[18px] border-2 p-3.5 ${frame} ${withdrawn ? "opacity-80" : ""}`}>
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="text-ink-soft">{longDate(a.date)}</span>
        {matched && <span className="inline-flex items-center gap-1 rounded-full bg-tomate px-2 py-0.5 text-xs font-bold text-white"><Icon name="alert" size={13} />{t("alertas.coincide")}</span>}
        {!matched && forFamily && !withdrawn && <span className="rounded-full bg-azafran px-2 py-0.5 text-xs font-bold text-tinta">{t("alertas.de_tu_familia")}</span>}
        {a.kind === "update" && <span className="rounded-full border-2 border-line px-2 py-0.5 text-xs font-bold">{t("alertas.ampliacion_tag")}</span>}
        {withdrawn && <span className="rounded-full border-2 border-line px-2 py-0.5 text-xs font-bold">{t("alertas.retirada")}</span>}
      </div>
      <p className="mt-1.5 font-semibold leading-snug" data-i18n-skip>{a.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {a.allergens.map((x) => (
          <span key={x} className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-1 pr-2 text-xs font-bold ${mine.has(x) ? "bg-azafran text-tinta" : "bg-bg text-ink"}`}>
            <AllergenIcon allergen={x} size={15} />{allergenName(x)}
          </span>
        ))}
        <a href={a.url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline decoration-2 underline-offset-4">
          {t("alertas.leer_aesan")}
        </a>
      </div>
    </li>
  );
}

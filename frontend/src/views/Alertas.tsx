import { useStore } from "../lib/store";
import { refreshFeed, useAlerts } from "../lib/alerts";
import { AlertItem } from "../components/AlertItem";
import { allergenName } from "../lib/verdict";
import { fmtDate, t } from "../i18n";
import { AllergenIcon, Icon } from "../components/Icons";
import { Empty, ListSkeleton, PageHeader, SectionTitle } from "../components/kit";
import { ArtAlerts } from "../components/Art";

export default function Alertas() {
  const { alerts, family, feed, loading, failed } = useAlerts();
  const hasScans = useStore((s) => s.history.length > 0);
  const date = (iso?: string | null) => (iso ? fmtDate(Date.parse(iso), { day: "numeric", month: "long", year: "numeric" }) : "");

  return (
    <div>
      <PageHeader title={t("alertas.titulo")} sub={t("alertas.subtitulo")} />

      <SectionTitle>{t("alertas.para_tus_productos")}</SectionTitle>
      {!feed && loading ? <ListSkeleton rows={2} /> : alerts.length === 0 ? (
        <Empty art={<ArtAlerts />} title={t("alertas.ninguna_titulo")} text={hasScans ? t("alertas.ninguna_texto") : t("alertas.ninguna_sin_escaneos")} />
      ) : (
        <ul className="space-y-3">{alerts.map((a) => <AlertItem key={a.id} a={a} />)}</ul>
      )}

      {family.length > 0 && (
        <>
          <SectionTitle>{t("alertas.recientes_familia")}</SectionTitle>
          <p className="-mt-2 mb-3 text-sm text-ink-soft">{t("alertas.recientes_texto")}</p>
          <ul className="space-y-2">
            {family.map((a) => (
              <li key={a.id} className="rounded-[18px] border-2 border-line bg-surface p-3.5">
                <p className="text-sm text-ink-soft">{date(a.date)}{a.kind === "update" && ` · ${t("alertas.ampliacion")}`}</p>
                <p className="mt-1 font-semibold leading-snug">{a.title}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {a.allergens.map((x) => (
                    <span key={x} className="inline-flex items-center gap-1 rounded-full bg-azafran py-0.5 pl-1 pr-2 text-xs font-bold text-tinta">
                      <AllergenIcon allergen={x} size={15} />{allergenName(x)}
                    </span>
                  ))}
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline decoration-2 underline-offset-4">
                    {t("alertas.leer_aesan")}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-8 rounded-[18px] bg-surface p-4 text-sm text-ink-soft">
        <p className="font-semibold text-ink">
          {failed && !feed ? t("alertas.sin_datos") : feed?.source === "snapshot" ? t("alertas.fuente_copia", { fecha: date(feed.snapshot_of) }) : t("alertas.fuente_vivo")}
        </p>
        <p className="mt-1">{t("alertas.privacidad")}</p>
        <div className="mt-2 flex flex-wrap gap-x-4">
          <button onClick={() => refreshFeed(true)} disabled={loading} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline decoration-2 underline-offset-4">
            <Icon name="refresh" size={18} className={loading ? "animate-spin motion-reduce:animate-none" : ""} />{t("alertas.actualizar")}
          </button>
          {feed && <a href={feed.list_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-2 underline-offset-4">{t("alertas.ver_listado")}</a>}
        </div>
      </div>
    </div>
  );
}


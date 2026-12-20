import { go } from "../lib/router";
import { dismissAlert } from "../lib/store";
import type { AppAlert } from "../lib/alerts";
import { t } from "../i18n";
import { Icon } from "./Icons";
import { Avatar } from "./kit";

/** One alert card: tomato when it affects someone in the family, saffron otherwise. */
export function AlertItem({ a, compact = false }: { a: AppAlert; compact?: boolean }) {
  const tone = a.severity === "high" ? "bg-tomate text-white" : "bg-azafran text-tinta";
  return (
    <li className={`overflow-hidden rounded-[22px] border-[2.5px] border-tinta shadow-[4px_4px_0_#24122B] ${tone}`}>
      <div className="flex gap-3 p-4">
        <Icon name={a.kind === "aesan" ? "alert" : "refresh"} size={28} className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="font-display text-[19px] font-extrabold leading-tight tracking-tight">{a.title}</p>
          <p className="mt-1.5 text-[15px] leading-snug">{a.body}</p>
          {a.who.length > 0 && (
            <p className="mt-2 flex gap-1.5">{a.who.map((m) => <Avatar key={m.name} m={m} size={26} inverse />)}</p>
          )}
          {a.snapshot && <p className="mt-2 text-xs font-semibold opacity-90">{t("alertas.es_copia")}</p>}
        </div>
      </div>
      {!compact && (
        <div className="flex flex-wrap gap-2 border-t-2 border-black/15 bg-black/10 px-3 py-2">
          {a.recordId && <button onClick={() => go(`resultado/${a.recordId}`)} className="min-h-11 rounded-xl px-3 font-semibold underline decoration-2 underline-offset-4">{t("alertas.ver_producto")}</button>}
          {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl px-3 font-semibold underline decoration-2 underline-offset-4">{t("alertas.leer_aesan")}</a>}
          <button onClick={() => dismissAlert(a.id)} className="ml-auto min-h-11 rounded-xl px-3 font-semibold">{t("alertas.entendido")}</button>
        </div>
      )}
    </li>
  );
}

import { useMemo } from "react";
import { SafetyBar } from "../App";
import { back, go } from "../lib/router";
import { useStore, type Severity } from "../lib/store";
import { allergenName } from "../lib/verdict";
import { decodeCaregiver, telHref } from "../lib/card";
import { baseIsLocal, caregiverPayload, linkFor, pathFor, type CaregiverPayload } from "../lib/link";
import { shareText } from "../lib/share";
import { fmtDate, t } from "../i18n";
import type { Key } from "../i18n/es";
import { AllergenIcon, Icon } from "../components/Icons";
import { Avatar, Btn, Empty, IconButton } from "../components/kit";
import { Qr } from "../components/Qr";
import { ArtFamily } from "../components/Art";

/**
 * `cuidador/<memberId>`: the parent's share screen (QR + link to `/c/p#d=…`).
 * The caregiver's read-only view is `ReadOnly`, opened from that link (or an old `cuidador/v1.…` link).
 */
export default function Cuidador({ data }: { data?: string }) {
  if (data?.startsWith("v1.")) return <ReadOnly p={decodeCaregiver(data)} />;
  return <ShareScreen id={data} />;
}

function ShareScreen({ id }: { id?: string }) {
  const members = useStore((s) => s.members);
  const m = members.find((x) => x.id === id) ?? members[0];
  const link = useMemo(() => (m ? linkFor("p", caregiverPayload(m)) : ""), [m]);
  if (!m) {
    return (
      <div className="min-h-dvh"><SafetyBar />
        <div className="px-4"><Empty art={<ArtFamily />} title={t("familia.vacia_titulo")} text={t("familia.vacia_texto")}
          action={<Btn onClick={() => go("familia/nuevo")}>{t("familia.anadir_persona")}</Btn>} /></div>
      </div>
    );
  }
  const missing = [!m.caregiver_notes.trim() && t("cuidador.falta_notas"), !m.contacts.some((c) => c.phone.trim()) && t("cuidador.falta_contactos")].filter(Boolean) as string[];
  return (
    <div className="min-h-dvh pb-16">
      <SafetyBar />
      <div className="flex items-center gap-2 px-3 pt-3">
        <IconButton name="back" label={t("comun.volver")} onClick={() => back("familia")} />
        <h1 className="font-display text-2xl font-extrabold tracking-tight">{t("cuidador.compartir_titulo")}</h1>
      </div>
      <div className="px-4">
        <p className="mt-1 text-[17px]">{t("cuidador.compartir_texto", { nombre: m.name })}</p>
        <div className="mt-4 flex flex-col items-center rounded-[28px] border-[2.5px] border-tinta bg-surface p-5 shadow-[4px_4px_0_#24122B] dark:border-line">
          <div className="flex items-center gap-2 self-start"><Avatar m={m} size={36} /><span className="font-display text-xl font-extrabold">{m.name}</span></div>
          <div className="mt-4" data-testid="qr"><Qr value={link} size={232} label={t("cuidador.qr", { nombre: m.name })} /></div>
          <p className="mt-3 text-center text-sm text-ink-soft">{t("cuidador.qr_texto")}</p>
          {baseIsLocal() && <p className="mt-2 rounded-xl bg-azafran px-3 py-2 text-center text-sm font-semibold text-tinta">{t("enlace.local", { host: new URL(link).host })}</p>}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Btn icon="share" onClick={() => shareText(t("cuidador.titulo_de", { nombre: m.name }), t("cuidador.mensaje", { nombre: m.name }), link)}>{t("comun.compartir")}</Btn>
          <Btn kind="ghost" icon="info" onClick={() => location.assign(pathFor("p", caregiverPayload(m)))}>{t("cuidador.ver_como")}</Btn>
        </div>
        {missing.length > 0 && (
          <div className="mt-4 rounded-2xl bg-azafran p-4 text-tinta">
            <p className="font-semibold">{t("cuidador.falta_titulo")}</p>
            <ul className="mt-1 list-disc pl-5">{missing.map((x) => <li key={x}>{x}</li>)}</ul>
            <button onClick={() => go(`familia/${m.id}`)} className="mt-2 min-h-11 font-semibold underline decoration-2 underline-offset-4">{t("cuidador.completar")}</button>
          </div>
        )}
        <h2 className="mt-6 text-xl">{t("cuidador.que_incluye")}</h2>
        <ul className="mt-2 space-y-1.5 text-[16px]">
          {(["incluye_alergias", "incluye_notas", "incluye_contactos"] as const).map((k) => (
            <li key={k} className="flex gap-2"><Icon name="check" size={20} className="mt-0.5 shrink-0 text-oliva" />{t(`cuidador.${k}` as Key)}</li>
          ))}
          <li className="flex gap-2"><Icon name="close" size={20} className="mt-0.5 shrink-0 text-tomate" />{t("cuidador.no_incluye")}</li>
        </ul>
        <p className="mt-4 rounded-2xl bg-surface p-4 text-sm text-ink-soft">{t("cuidador.privacidad")}</p>
      </div>
    </div>
  );
}

const SEV_ORDER: Record<string, number> = { anaphylaxis: 0, allergy: 1, "": 2, intolerance: 3 };

export function ReadOnly({ p }: { p: CaregiverPayload | null }) {
  if (!p) {
    return (
      <div className="min-h-dvh"><SafetyBar />
        <div className="px-4"><Empty art={<ArtFamily />} title={t("cuidador.roto_titulo")} text={t("cuidador.roto_texto")} /></div>
      </div>
    );
  }
  const allergens = [...p.al].sort((a, b) => SEV_ORDER[a[1]] - SEV_ORDER[b[1]]);
  const who = { name: p.n, color: "#24122B" };
  return (
    <div className="min-h-dvh pb-16">
      <SafetyBar />
      <header className="bg-chrome px-4 pb-6 pt-4 text-white">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold"><Icon name="shield" size={16} />{t("cuidador.solo_lectura")}</p>
        <div className="mt-4 flex items-center gap-3">
          <Avatar m={who} size={56} inverse />
          <div>
            <h1 className="font-display text-[40px] font-extrabold leading-none tracking-tight">{p.n}</h1>
            {p.age ? <p className="mt-1 text-white/85">{t("familia.edad", { n: p.age })}</p> : null}
          </div>
        </div>
        <p className="mt-3 text-sm text-white/75">{t("cuidador.escrito_el", { fecha: fmtDate(p.d, { day: "numeric", month: "long", year: "numeric" }) })}</p>
      </header>

      <div className="px-4">
        <a href="tel:112" className="press -mt-0 mt-4 flex min-h-[76px] items-center justify-center gap-3 rounded-[24px] border-[3px] border-tinta bg-tomate font-display text-[28px] font-extrabold tracking-tight text-white shadow-[4px_4px_0_#24122B]">
          <Icon name="phone" size={30} />{t("cuidador.llamar_112")}
        </a>

        <h2 className="mt-6 text-2xl">{t("cuidador.alergias")}</h2>
        {allergens.length === 0 ? <p className="mt-2 text-ink-soft">{t("familia.sin_alergenos")}</p> : (
          <ul className="mt-2 space-y-2">
            {allergens.map(([a, sev]) => (
              <li key={a} className={`flex items-center gap-3 rounded-2xl border-2 p-3 ${sev === "anaphylaxis" ? "border-tomate bg-tomate text-white" : "border-line bg-surface"}`}>
                <AllergenIcon allergen={a} size={28} className="shrink-0" />
                <span>
                  <span className="block font-display text-[22px] font-extrabold leading-tight">{allergenName(a)}</span>
                  {sev && <span className="block font-semibold">{t(`gravedad.${sev as Severity}` as Key)}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {p.ex.length > 0 && <p className="mt-3 text-[17px]"><b>{t("cuidador.evita_tambien")}</b> {p.ex.join(", ")}</p>}

        <h2 className="mt-6 text-2xl">{t("cuidador.notas")}</h2>
        {p.notes.trim()
          ? <p className="mt-2 whitespace-pre-line rounded-2xl border-2 border-line bg-surface p-4 text-[18px] leading-relaxed">{p.notes}</p>
          : <p className="mt-2 text-ink-soft">{t("cuidador.sin_notas")}</p>}

        <h2 className="mt-6 text-2xl">{t("cuidador.contactos")}</h2>
        {p.c.length === 0 ? <p className="mt-2 text-ink-soft">{t("cuidador.sin_contactos")}</p> : (
          <ul className="mt-2 space-y-2">
            {p.c.map(([name, phone]) => (
              <li key={phone}>
                <a href={telHref(phone)} className="flex min-h-16 items-center gap-3 rounded-2xl border-2 border-ink bg-surface px-4">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-oliva text-white"><Icon name="phone" size={20} /></span>
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{name || phone}</span>{name && <span className="block text-ink-soft">{phone}</span>}</span>
                  <span className="font-semibold">{t("cuidador.llamar")}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-6 rounded-2xl bg-surface p-4 text-sm text-ink-soft">{t("cuidador.aviso")}</p>
      </div>
    </div>
  );
}

import { useMemo, useState } from "react";
import { SafetyBar } from "../App";
import { back, go, useRoute } from "../lib/router";
import { useStore, type Member } from "../lib/store";
import { allergenName } from "../lib/verdict";
import { CARD_ALLERGEN, CARD_LANGS, CARD_TEXT, LABEL_LANGS, LABEL_WORDS, MAY_CONTAIN, cardPlainText, cardSeverity, type CardLang, type LabelLang } from "../lib/card";
import { shareText } from "../lib/share";
import { baseIsLocal, cardPayload, linkFor } from "../lib/link";
import { canSpeak, speak, stopSpeaking } from "../lib/feedback";
import { t } from "../i18n";
import { AllergenIcon, Icon } from "../components/Icons";
import { Avatar, Btn, Empty, IconButton, Sheet } from "../components/kit";
import { Qr } from "../components/Qr";
import { ArtFamily } from "../components/Art";

export default function Tarjeta({ id }: { id?: string }) {
  const route = useRoute();
  const all = useStore((s) => s.members);
  const members = useMemo(() => all.filter((m) => m.allergens.length || m.custom_exclusions.length), [all]);
  const m = members.find((x) => x.id === id) ?? members[0];
  const lang = (CARD_LANGS.find((l) => l.id === route.query.get("lang"))?.id ?? "es") as CardLang;
  const [qr, setQr] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const read = () => {
    if (!m) return;
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    const locale = CARD_LANGS.find((l) => l.id === lang)!.locale;
    if (speak(cardPlainText(m, lang).replace(/•/g, ""), locale, () => setSpeaking(false))) setSpeaking(true);
  };
  const link = m ? linkFor("t", cardPayload(m, lang)) : "";
  const setLang = (l: CardLang) => go(`tarjeta/${m?.id ?? ""}?lang=${l}`, { replace: true });

  return (
    <div className="min-h-dvh bg-chrome pb-16 text-white print:bg-white print:pb-0">
      <SafetyBar />
      <div className="no-print flex items-center gap-2 px-3 pt-3">
        <IconButton name="back" label={t("comun.volver")} onClick={() => back("familia")} className="text-white" />
        <h1 className="font-display text-2xl font-extrabold tracking-tight">{t("tarjeta.titulo")}</h1>
      </div>

      {!m ? (
        <div className="px-4 text-ink"><Empty art={<ArtFamily />} title={t("tarjeta.sin_alergias_titulo")} text={t("tarjeta.sin_alergias_texto")}
          action={<Btn onClick={() => go("familia")}>{t("nav.familia")}</Btn>} /></div>
      ) : (
        <>
          {members.length > 1 && (
            <div className="no-print no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4" role="group" aria-label={t("tarjeta.de_quien")}>
              {members.map((x) => (
                <button key={x.id} aria-pressed={x.id === m.id} onClick={() => go(`tarjeta/${x.id}?lang=${lang}`, { replace: true })}
                  className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border-2 py-1 pl-1 pr-4 font-semibold ${x.id === m.id ? "border-azafran bg-azafran text-tinta" : "border-white/30"}`}>
                  <Avatar m={x} size={30} />{x.name}
                </button>
              ))}
            </div>
          )}
          <div className="no-print no-scrollbar mt-3 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label={t("tarjeta.idioma")}>
            {CARD_LANGS.map((l) => (
              <button key={l.id} lang={l.locale} aria-pressed={l.id === lang} onClick={() => setLang(l.id)}
                className={`min-h-10 shrink-0 rounded-xl px-3.5 text-[15px] font-semibold ${l.id === lang ? "bg-white text-tinta" : "bg-white/10 text-white"}`}>{l.name}</button>
            ))}
          </div>

          <Card m={m} lang={lang} />

          <div className={`no-print mt-4 grid gap-2 px-4 ${canSpeak() ? "grid-cols-4" : "grid-cols-3"}`}>
            {canSpeak() && <Action icon="speaker" label={speaking ? t("tarjeta.parar") : t("tarjeta.leer")} onClick={read} pressed={speaking} />}
            <Action icon="share" label={t("comun.compartir")} onClick={() => shareText(CARD_TEXT[lang].title, cardPlainText(m, lang), link)} />
            <Action icon="qr" label={t("tarjeta.qr")} onClick={() => setQr(true)} />
            <Action icon="print" label={t("tarjeta.imprimir")} onClick={() => window.print()} />
          </div>
          <p className="no-print mt-3 px-5 text-sm text-white/75">{t("tarjeta.nota")}</p>

          <Viaje m={m} lang={lang} />

          <div className="text-ink">
            <Sheet open={qr} onClose={() => setQr(false)} title={t("tarjeta.qr_titulo")}>
              <div className="grid place-items-center py-2" data-testid="qr"><Qr value={link} size={300} level="M" label={t("tarjeta.qr_titulo")} /></div>
              <p className="mt-3 text-center text-ink-soft">{t("tarjeta.qr_texto", { idioma: CARD_LANGS.find((l) => l.id === lang)!.name })}</p>
              {baseIsLocal() && <p className="mt-2 rounded-xl bg-azafran px-3 py-2 text-center text-sm font-semibold text-tinta">{t("enlace.local", { host: new URL(link).host })}</p>}
            </Sheet>
          </div>
        </>
      )}
    </div>
  );
}

function Action({ icon, label, onClick, pressed }: { icon: "share" | "qr" | "print" | "speaker"; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <button onClick={onClick} aria-pressed={pressed} className="press flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-2xl bg-white/10 font-semibold">
      <Icon name={icon} size={24} />{label}
    </button>
  );
}

/** The card itself: the language of the place, large type, for a waiter to read at arm's length. */
export function Card({ m, lang }: { m: Member; lang: CardLang }) {
  const c = CARD_TEXT[lang];
  const locale = CARD_LANGS.find((l) => l.id === lang)!.locale;
  return (
    <article lang={locale} aria-label={c.title} className="print-card mx-3 mt-4 overflow-hidden rounded-[28px] border-[3px] border-tinta bg-white text-tinta shadow-[6px_6px_0_#F4B223]">
      <header className="flex items-center gap-3 px-5 pb-4 pt-5 text-white" style={{ background: m.color }}>
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-tinta"><Icon name="alert" size={28} /></span>
        <div className="min-w-0">
          <p className="hyphens-auto font-display text-[28px] font-extrabold leading-[1.05] tracking-tight [overflow-wrap:anywhere]">{c.title}</p>
          <p className="mt-1 text-lg font-semibold text-white/90">{m.name}</p>
        </div>
      </header>
      <div className="px-5 pb-5 pt-4">
        <p className="text-xl font-semibold">{c.has(m.name)}</p>
        <ul className="mt-3 space-y-2">
          {m.allergens.map((a) => {
            const sev = m.severity[a];
            const severe = sev === "anaphylaxis";
            return (
              <li key={a} className={`flex items-start gap-3 rounded-2xl px-3 py-2.5 ${severe ? "bg-tomate text-white" : "bg-[#F3EEF4]"}`}>
                <AllergenIcon allergen={a} size={30} className="mt-0.5 shrink-0" />
                <span>
                  <span className="block font-display text-[24px] font-extrabold leading-tight tracking-tight">{CARD_ALLERGEN[a]?.[lang] ?? allergenName(a)}</span>
                  {cardSeverity(sev, lang) && <span className={`block text-[17px] font-semibold ${severe ? "" : "text-[#5B4A60]"}`}>{cardSeverity(sev, lang)}</span>}
                </span>
              </li>
            );
          })}
        </ul>
        {m.custom_exclusions.length > 0 && <p className="mt-3 text-lg"><b>{c.also}</b> {m.custom_exclusions.join(", ")}</p>}
        <p className="mt-4 text-[19px] leading-snug">{c.ask}</p>
        <p className="mt-3 text-[19px] font-semibold leading-snug">{c.doubt}</p>
        <p className="mt-4 flex items-center gap-3 rounded-2xl border-[3px] border-tomate px-4 py-3 text-[19px] font-semibold leading-snug text-tomate">
          <span className="font-display text-[34px] font-extrabold leading-none">112</span>{c.emergency}
        </p>
        <p className="mt-4 font-display text-2xl font-extrabold">{c.thanks}</p>
      </div>
    </article>
  );
}

/** Modo viaje: the words to look for on labels in the chosen language. */
function Viaje({ m, lang }: { m: Member; lang: CardLang }) {
  const ll = (LABEL_LANGS as string[]).includes(lang) ? (lang as LabelLang) : null;
  const name = CARD_LANGS.find((l) => l.id === lang)!.name;
  return (
    <section className="no-print mx-3 mt-8 rounded-[24px] bg-bg p-4 text-ink">
      <div className="flex items-center gap-2"><Icon name="globe" size={24} /><h2 className="text-2xl">{t("viaje.titulo")}</h2></div>
      <p className="mt-1 text-ink-soft">{t("viaje.texto")}</p>
      {!ll ? <p className="mt-3 rounded-2xl bg-surface p-3 font-semibold">{t("viaje.elige_idioma")}</p> : (
        <>
          <p className="mt-3 font-semibold">{t("viaje.en_etiquetas", { idioma: name })}</p>
          <ul className="mt-2 space-y-2">
            {m.allergens.map((a) => (
              <li key={a} className="rounded-2xl border-2 border-line bg-surface p-3">
                <p className="flex items-center gap-2 font-semibold"><AllergenIcon allergen={a} size={20} />{allergenName(a)}</p>
                <p lang={lang} className="mt-1 font-display text-[19px] font-extrabold leading-snug tracking-tight">{LABEL_WORDS[ll][a]?.join(" · ")}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">{t("viaje.trazas")} <b lang={lang}>{MAY_CONTAIN[ll]}</b></p>
        </>
      )}
      <Btn kind="secondary" icon="scan" className="mt-4 w-full" onClick={() => go("escanear")}>{t("viaje.escanear")}</Btn>
    </section>
  );
}

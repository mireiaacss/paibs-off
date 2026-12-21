import { useEffect, useMemo, useRef, useState } from "react";
import { SafetyBar } from "../App";
import { readCard, readCaregiver, readSharedLocation } from "../lib/link";
import { CARD_LANGS, type CardLang } from "../lib/card";
import type { Member, Severity } from "../lib/store";
import { t } from "../i18n";
import { Empty } from "../components/kit";
import { ArtFamily } from "../components/Art";
import { ReadOnly } from "./Cuidador";
import { Card } from "./Tarjeta";

/** What opens on someone else's phone from a QR or a shared link: `/c/p#d=…` or `/c/t#d=…`. No family data, no login. */
export default function Compartido() {
  const shared = readSharedLocation();
  if (shared?.kind === "p") return <ReadOnly p={readCaregiver(shared.data)} />;
  return <CardView data={shared?.data ?? ""} />;
}

function CardView({ data }: { data: string }) {
  const p = useMemo(() => readCard(data), [data]);
  const [lang, setLang] = useState<CardLang>(() => (CARD_LANGS.find((l) => l.id === p?.l)?.id ?? "es") as CardLang);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => { active.current?.scrollIntoView({ inline: "center", block: "nearest" }); }, [lang]);
  if (!p) {
    return (
      <div className="min-h-dvh"><SafetyBar />
        <div className="px-4"><Empty art={<ArtFamily />} title={t("enlace.roto_titulo")} text={t("enlace.roto_texto")} /></div>
      </div>
    );
  }
  const m: Member = {
    id: "shared", name: p.n, role: "child", allergens: p.al.map(([a]) => a), custom_exclusions: p.ex, notes: "", color: "#C2410C", age: null,
    severity: Object.fromEntries(p.al.filter(([, s]) => s).map(([a, s]) => [a, s as Severity])), caregiver_notes: "",
    contacts: p.c.map(([name, phone]) => ({ name, phone })),
  };
  return (
    <div className="min-h-dvh bg-chrome pb-12 text-white">
      <SafetyBar />
      <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label={t("enlace.idioma")}>
        {CARD_LANGS.map((l) => (
          <button key={l.id} ref={l.id === lang ? active : undefined} lang={l.locale} aria-pressed={l.id === lang} onClick={() => setLang(l.id as CardLang)}
            className={`min-h-11 shrink-0 rounded-xl px-3.5 text-[15px] font-semibold ${l.id === lang ? "bg-white text-tinta" : "bg-white/10 text-white"}`}>{l.name}</button>
        ))}
      </div>
      <Card m={m} lang={lang} />
      <p className="mt-6 px-5 text-sm text-white/75"><a href="/" className="underline decoration-2 underline-offset-4">{t("enlace.hecho_con")}</a></p>
    </div>
  );
}

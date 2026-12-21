import { useState } from "react";
import { SafetyBar } from "../App";
import { go } from "../lib/router";
import { newMember, saveMember, setSettings, useStore, type Severity } from "../lib/store";
import { loadDemo } from "../lib/demo";
import { canSpeak } from "../lib/feedback";
import { allergenName } from "../lib/verdict";
import { LANGS, setLang, t, useLang } from "../i18n";
import { AllergenIcon, Icon, Logo } from "../components/Icons";
import { ALLERGENS, Btn, errorText, Switch, toast } from "../components/kit";

const STEPS = 4;

/** Feature 15: a short first run. Every step can be skipped; nothing is required to use the app. */
export default function Onboarding() {
  const lang = useLang();
  const settings = useStore((s) => s.settings);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(settings.userName);
  const [who, setWho] = useState("");
  const [role, setRole] = useState<"child" | "adult">("child");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [severe, setSevere] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const finish = (to = "inicio") => { setSettings({ onboarded: true, userName: name.trim() }); go(to, { replace: true }); };
  const demo = async () => {
    setBusy(true);
    try { await loadDemo(); go("inicio", { replace: true }); } catch (e) { toast(errorText(e), "danger"); setBusy(false); }
  };
  const savePerson = () => {
    if (who.trim()) {
      const severity: Record<string, Severity> = {};
      for (const a of allergens) severity[a] = severe.includes(a) ? "anaphylaxis" : "allergy";
      const r = saveMember(newMember({ name: who.trim(), role, allergens, severity }));
      if (!r.ok) { setErr(t("familia.duplicado", { nombre: r.duplicate.name })); return; }
    }
    setStep(3);
  };
  const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  return (
    <div className="flex min-h-dvh flex-col bg-chrome text-white">
      <SafetyBar />
      <div className="flex items-center justify-between px-5 pt-4">
        <ol className="flex gap-1.5" aria-label={t("onb.paso", { n: step + 1, total: STEPS })}>
          {Array.from({ length: STEPS }, (_, i) => <li key={i} className={`h-2 rounded-full transition-all ${i === step ? "w-8 bg-azafran" : i < step ? "w-2 bg-azafran" : "w-2 bg-white/25"}`} />)}
        </ol>
        {step < 3 && <button onClick={() => finish()} className="min-h-11 px-2 font-semibold text-white/80 underline decoration-2 underline-offset-4">{t("onb.saltar")}</button>}
      </div>

      <main className="flex flex-1 flex-col px-5 pb-[max(env(safe-area-inset-bottom),24px)] pt-6">
        {step === 0 && (
          <>
            <div className="flex items-center gap-3 text-azafran"><Logo size={56} /><span className="font-display text-[44px] font-extrabold leading-none text-white">{t("app.nombre")}</span></div>
            <h1 className="display mt-8 text-[54px] leading-[0.95]">{t("onb.titulo")}</h1>
            <ul className="mt-8 space-y-4 text-[18px] leading-snug">
              {(["onb.p1", "onb.p2", "onb.p3"] as const).map((k, i) => (
                <li key={k} className="flex gap-3">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${["bg-tomate", "bg-azafran text-tinta", "bg-oliva"][i]}`}>
                    <Icon name={(["scan", "alert", "shield"] as const)[i]} size={20} />
                  </span>
                  <span className="pt-1">{t(k)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto grid gap-2 pt-8">
              <Btn onClick={() => setStep(1)} className="!border-azafran !bg-azafran !text-tinta">{t("onb.empezar")}</Btn>
              <button onClick={demo} disabled={busy} className="min-h-12 rounded-2xl border-2 border-white/30 font-semibold">{busy ? t("comun.cargando") : t("onb.ejemplo")}</button>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="display text-[44px] leading-[0.95]">{t("onb.nombre_titulo")}</h1>
            <label htmlFor="onb-nombre" className="mt-6 block font-semibold">{t("onb.nombre_label")}</label>
            <input id="onb-nombre" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" autoFocus
              className="mt-2 min-h-14 w-full rounded-2xl border-2 border-white/30 bg-white/10 px-4 text-xl text-white placeholder:text-white/50" />
            <p className="mt-6 font-semibold">{t("ajustes.idioma")}</p>
            <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label={t("ajustes.idioma")}>
              {LANGS.map((l) => (
                <button key={l.id} aria-pressed={lang === l.id} onClick={() => setLang(l.id)}
                  className={`min-h-12 rounded-2xl font-semibold ${lang === l.id ? "bg-white text-tinta" : "bg-white/10"}`}>{l.name}</button>
              ))}
            </div>
            <div className="mt-auto pt-8"><Btn onClick={() => setStep(2)} className="w-full !border-azafran !bg-azafran !text-tinta">{t("onb.siguiente")}</Btn></div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="display text-[40px] leading-[0.95]">{t("onb.persona_titulo")}</h1>
            <p className="mt-2 text-white/80">{t("onb.persona_texto")}</p>
            <label htmlFor="onb-quien" className="mt-5 block font-semibold">{t("onb.persona_nombre")}</label>
            <input id="onb-quien" value={who} onChange={(e) => { setWho(e.target.value); setErr(null); }}
              className="mt-2 min-h-12 w-full rounded-2xl border-2 border-white/30 bg-white/10 px-4 text-lg text-white" aria-invalid={!!err} />
            {err && <p role="alert" className="mt-2 rounded-xl bg-tomate px-3 py-2 font-semibold">{err}</p>}
            <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={t("onb.persona_titulo")}>
              {(["child", "adult"] as const).map((r) => (
                <button key={r} aria-pressed={role === r} onClick={() => setRole(r)}
                  className={`min-h-11 rounded-xl font-semibold ${role === r ? "bg-white text-tinta" : "bg-white/10"}`}>{t(`familia.rol_${r}`)}</button>
              ))}
            </div>
            <p className="mt-5 font-semibold">{t("onb.alergenos")}</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {ALLERGENS.map((a) => {
                const on = allergens.includes(a);
                return (
                  <button key={a} aria-pressed={on} onClick={() => { setAllergens(toggle(allergens, a)); if (on) setSevere(severe.filter((x) => x !== a)); }}
                    className={`flex min-h-12 items-center gap-2 rounded-xl px-3 text-left font-semibold ${on ? "bg-azafran text-tinta" : "bg-white/10"}`}>
                    <AllergenIcon allergen={a} size={22} className="shrink-0" />{allergenName(a)}
                  </button>
                );
              })}
            </div>
            {allergens.length > 0 && (
              <>
                <p className="mt-5 font-semibold">{t("onb.graves")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {allergens.map((a) => (
                    <button key={a} aria-pressed={severe.includes(a)} onClick={() => setSevere(toggle(severe, a))}
                      className={`min-h-11 rounded-full border-2 px-4 font-semibold ${severe.includes(a) ? "border-tomate bg-tomate" : "border-white/30"}`}>{allergenName(a)}</button>
                  ))}
                </div>
              </>
            )}
            <div className="mt-auto grid gap-2 pt-8">
              <Btn onClick={savePerson} className="!border-azafran !bg-azafran !text-tinta">{who.trim() ? t("onb.guardar_persona") : t("onb.despues")}</Btn>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="display text-[48px] leading-[0.95]">{name.trim() ? t("onb.listo_titulo", { nombre: name.trim() }) : t("onb.listo_titulo_sin")}</h1>
            <p className="mt-3 text-[18px] text-white/85">{t("onb.listo_texto")}</p>
            <div className="mt-6 rounded-[22px] bg-white px-4 text-ink">
              <Switch checked={settings.lupa} onChange={(v) => setSettings({ lupa: v })} label={t("ajustes.lupa")} hint={t("ajustes.lupa_texto")} />
              {canSpeak() && <Switch checked={settings.voice} onChange={(v) => setSettings({ voice: v })} label={t("ajustes.voz")} hint={t("ajustes.voz_texto")} />}
            </div>
            <p className="mt-4 text-sm text-white/75">{t("onb.privacidad")}</p>
            <div className="mt-auto grid gap-2 pt-8">
              <Btn icon="scan" onClick={() => finish("escanear")} className="!border-tomate !bg-tomate">{t("onb.primer_escaneo")}</Btn>
              <button onClick={() => finish()} className="min-h-12 rounded-2xl border-2 border-white/30 font-semibold">{t("onb.ir_inicio")}</button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

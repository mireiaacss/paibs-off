import { useState } from "react";
import { go } from "../lib/router";
import { resetAll, setSettings, useStore, type Settings } from "../lib/store";
import { loadDemo } from "../lib/demo";
import { canSpeak, speak } from "../lib/feedback";
import { LANGS, setLang, t, useLang } from "../i18n";
import { Icon, type IconName } from "../components/Icons";
import { Btn, errorText, PageHeader, SectionTitle, Switch, toast } from "../components/kit";

export default function Ajustes() {
  const lang = useLang();
  const s = useStore((x) => x.settings);
  const demo = useStore((x) => x.demo);
  const [name, setName] = useState(s.userName);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Settings>) => setSettings(p);

  const demoLoad = async () => {
    setBusy(true);
    try { await loadDemo(); toast(t("ajustes.demo_cargado")); go("inicio"); } catch (e) { toast(errorText(e), "danger"); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title={t("ajustes.titulo")} />

      <label htmlFor="aj-nombre" className="mt-4 block font-semibold">{t("ajustes.tu_nombre")}</label>
      <input id="aj-nombre" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => set({ userName: name.trim() })} autoComplete="given-name"
        className="mt-2 min-h-12 w-full rounded-2xl border-2 border-line bg-surface px-4" />

      <SectionTitle>{t("ajustes.idioma")}</SectionTitle>
      <Segmented value={lang} onChange={(v) => setLang(v as typeof lang)} label={t("ajustes.idioma")}
        options={LANGS.map((l) => ({ id: l.id, label: l.name }))} />

      <SectionTitle>{t("ajustes.apariencia")}</SectionTitle>
      <Segmented value={s.theme} onChange={(v) => set({ theme: v as Settings["theme"] })} label={t("ajustes.apariencia")}
        options={[{ id: "system", label: t("ajustes.tema_sistema") }, { id: "light", label: t("ajustes.tema_claro"), icon: "sun" }, { id: "dark", label: t("ajustes.tema_oscuro"), icon: "moon" }]} />

      <SectionTitle>{t("ajustes.accesibilidad")}</SectionTitle>
      <div className="divide-y-2 divide-line rounded-[20px] border-2 border-line bg-surface px-4">
        <Switch checked={s.lupa} onChange={(v) => set({ lupa: v })} label={t("ajustes.lupa")} hint={t("ajustes.lupa_texto")} />
        <Switch checked={s.voice && canSpeak()} onChange={(v) => { set({ voice: v }); if (v) speak(t("ajustes.voz_prueba")); }}
          label={t("ajustes.voz")} hint={canSpeak() ? t("ajustes.voz_texto") : t("ajustes.voz_no")} />
        <Switch checked={s.sound} onChange={(v) => set({ sound: v })} label={t("ajustes.sonido")} hint={t("ajustes.sonido_texto")} />
        <Switch checked={s.haptics} onChange={(v) => set({ haptics: v })} label={t("ajustes.vibracion")} />
        <Switch checked={s.reduceMotion} onChange={(v) => set({ reduceMotion: v })} label={t("ajustes.movimiento")} />
      </div>

      <SectionTitle>{t("ajustes.datos")}</SectionTitle>
      <p className="-mt-1 text-[15px] text-ink-soft">{t("ajustes.datos_texto")}</p>
      <div className="mt-3 grid gap-2">
        {!demo && <Btn kind="ghost" icon="family" onClick={demoLoad} disabled={busy}>{busy ? t("comun.cargando") : t("ajustes.demo")}</Btn>}
        <Btn kind="ghost" icon="sparkle" onClick={() => go("onboarding")}>{t("ajustes.ver_bienvenida")}</Btn>
        {!confirm ? <Btn kind="ghost" icon="trash" onClick={() => setConfirm(true)}>{t("ajustes.borrar")}</Btn> : (
          <div role="alert" className="rounded-2xl bg-tomate p-4 text-white">
            <p className="font-semibold">{t("ajustes.borrar_seguro")}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => setConfirm(false)} className="min-h-12 rounded-2xl bg-white/20 font-semibold">{t("comun.cancelar")}</button>
              <button onClick={() => { resetAll(); localStorage.removeItem("ojo.aesan.v1"); go("onboarding"); }} className="min-h-12 rounded-2xl bg-white font-semibold text-tomate">{t("ajustes.borrar_si")}</button>
            </div>
          </div>
        )}
      </div>

      <SectionTitle>{t("ajustes.sobre")}</SectionTitle>
      <div className="rounded-[20px] border-2 border-line bg-surface p-4 text-[15px]">
        <p>{t("ajustes.sobre_texto")}</p>
        <p className="mt-2 text-ink-soft">{t("ajustes.fuentes")}</p>
        <button onClick={() => go("benchmark")} className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-semibold underline decoration-2 underline-offset-4">
          <Icon name="info" size={18} />{t("ajustes.como_medimos")}
        </button>
      </div>
    </div>
  );
}

function Segmented({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; label: string; options: { id: string; label: string; icon?: IconName }[] }) {
  return (
    <div role="group" aria-label={label} className="grid gap-1 rounded-2xl border-2 border-line bg-surface p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl font-semibold ${value === o.id ? "bg-tinta text-white dark:bg-azafran dark:text-tinta" : ""}`}>
          {o.icon && <Icon name={o.icon} size={18} />}{o.label}
        </button>
      ))}
    </div>
  );
}

import { groupsOf, personKey } from "../lib/family";
import { useState } from "react";
import { go } from "../lib/router";
import { MEMBER_COLORS, newMember, removeMember, saveMember, useStore, type Member, type Severity } from "../lib/store";
import { allergenLower, allergenName } from "../lib/verdict";
import { t } from "../i18n";
import type { Key } from "../i18n/es";
import { AllergenIcon, Icon } from "../components/Icons";
import { ALLERGENS, Avatar, Btn, Empty, PageHeader, toast } from "../components/kit";
import { ArtFamily } from "../components/Art";

const SEVERITIES: Severity[] = ["intolerance", "allergy", "anaphylaxis"];

export default function Familia({ edit }: { edit?: string }) {
  if (edit) return <MemberForm key={edit} id={edit} />;
  return <FamilyList />;
}

function FamilyList() {
  const members = useStore((s) => s.members);
  if (!members.length) {
    return (
      <>
        <PageHeader title={t("familia.titulo")} />
        <Empty art={<ArtFamily />} title={t("familia.vacia_titulo")} text={t("familia.vacia_texto")}
          action={<Btn icon="plus" onClick={() => go("familia/nuevo")}>{t("familia.anadir_persona")}</Btn>} />
      </>
    );
  }
  return (
    <div>
      <PageHeader title={t("familia.titulo")} sub={t("familia.subtitulo")} />
      <ul className="mt-4 space-y-3">
        {members.map((m) => (
          <li key={m.id} className="overflow-hidden rounded-[24px] border-[2.5px] border-tinta shadow-[4px_4px_0_#24122B] dark:border-line">
            <div className="flex items-center gap-3 p-4 text-white" style={{ background: m.color }}>
              <Avatar m={m} size={52} inverse />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[26px] font-extrabold leading-none tracking-tight">{m.name}</h2>
                <p className="mt-1 text-[15px] text-white/90">{m.age ? t("familia.edad", { n: m.age }) : t(`familia.rol_${m.role}` as Key)}</p>
              </div>
              <button onClick={() => go(`familia/${m.id}`)} className="flex min-h-11 items-center gap-1.5 rounded-full bg-black/20 px-4 font-semibold">
                <Icon name="edit" size={18} />{t("comun.editar")}
              </button>
            </div>
            <div className="bg-surface p-4">
              {m.allergens.length === 0 ? <p className="text-ink-soft">{t("familia.sin_alergenos")}</p> : (
                <ul className="flex flex-wrap gap-2">
                  {m.allergens.map((a) => {
                    const sev = m.severity[a];
                    return (
                      <li key={a} className={`inline-flex items-center gap-1.5 rounded-full border-2 py-1 pl-1.5 pr-3 text-sm font-semibold ${sev === "anaphylaxis" ? "border-tomate bg-tomate text-white" : "border-line"}`}>
                        <AllergenIcon allergen={a} size={18} />{allergenName(a)}
                        {sev && <span className="font-normal opacity-90">· {t(`gravedad.${sev}` as Key).toLocaleLowerCase()}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {m.custom_exclusions.length > 0 && <p className="mt-2 text-sm text-ink-soft">{t("familia.tambien_evita", { lista: m.custom_exclusions.join(", ") })}</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={() => go(`tarjeta/${m.id}`)} disabled={!m.allergens.length && !m.custom_exclusions.length}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-ink font-semibold disabled:opacity-40">
                  <Icon name="card" size={20} />{t("familia.tarjeta")}
                </button>
                <button onClick={() => go(`cuidador/${m.id}`)} className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-ink font-semibold">
                  <Icon name="qr" size={20} />{t("familia.cuidadores")}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Btn icon="plus" className="mt-5 w-full" onClick={() => go("familia/nuevo")}>{t("familia.anadir_persona")}</Btn>
      <p className="mt-4 text-center text-sm text-ink-soft">{t("familia.privacidad")}</p>
    </div>
  );
}

function MemberForm({ id }: { id: string }) {
  const members = useStore((s) => s.members);
  const existing = members.find((m) => m.id === id);
  const [m, setM] = useState<Member>(() => existing ?? newMember());
  const [custom, setCustom] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dup, setDup] = useState<string | null>(null);
  const set = (p: Partial<Member>) => setM((x) => ({ ...x, ...p }));

  const toggleAllergen = (a: string) => {
    const on = m.allergens.includes(a);
    const severity = { ...m.severity };
    if (on) delete severity[a]; else severity[a] = "allergy";
    set({ allergens: on ? m.allergens.filter((x) => x !== a) : [...m.allergens, a], severity });
  };
  const addCustom = () => {
    const v = custom.trim();
    if (v && !m.custom_exclusions.includes(v)) set({ custom_exclusions: [...m.custom_exclusions, v] });
    setCustom("");
  };
  const save = () => {
    if (!m.name.trim()) { setError(t("familia.falta_nombre")); return; }
    const r = saveMember({ ...m, name: m.name.trim(), contacts: m.contacts.filter((c) => c.name.trim() || c.phone.trim()) });
    if (!r.ok) { setDup(r.duplicate.id); setError(t("familia.duplicado", { nombre: r.duplicate.name })); return; }
    toast(t("familia.guardado", { nombre: m.name.trim() }));
    go("familia", { replace: true });
  };

  return (
    <div className="pb-8">
      <div className="flex items-center gap-2 pt-4">
        <button onClick={() => go("familia")} aria-label={t("comun.volver")} className="grid h-11 w-11 place-items-center rounded-full border-2 border-line"><Icon name="back" /></button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Avatar m={{ name: m.name || "?", color: m.color }} size={64} />
        <h1 className="display text-[40px]">{existing ? existing.name : t("familia.nueva_persona")}</h1>
      </div>

      <Field label={t("familia.nombre")} htmlFor="m-name">
        <input id="m-name" value={m.name} onChange={(e) => { set({ name: e.target.value }); setError(null); }} autoComplete="off"
          className="min-h-12 w-full rounded-2xl border-2 border-line bg-surface px-4 text-lg" aria-invalid={!!error} />
        {error && <p role="alert" className="mt-1 font-semibold text-tomate">{error}</p>}
        {dup && <button onClick={() => { setDup(null); setError(null); go(`familia/${dup}`, { replace: true }); }} className="mt-1 min-h-11 font-semibold underline decoration-2 underline-offset-4">{t("familia.abrir_existente", { nombre: members.find((x) => x.id === dup)?.name ?? "" })}</button>}
      </Field>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Field label={t("familia.edad_label")} htmlFor="m-age">
          <input id="m-age" type="number" inputMode="numeric" min={0} max={120} value={m.age ?? ""}
            onChange={(e) => set({ age: e.target.value ? Math.max(0, Math.min(120, Number(e.target.value))) : null })}
            className="min-h-12 w-full rounded-2xl border-2 border-line bg-surface px-4 text-lg" />
        </Field>
        <fieldset className="mt-5">
          <legend className="mb-1.5 font-semibold">{t("familia.rol")}</legend>
          <div className="grid grid-cols-2 gap-1 rounded-2xl border-2 border-line bg-surface p-1">
            {(["child", "adult"] as const).map((r) => (
              <button key={r} type="button" aria-pressed={m.role === r} onClick={() => set({ role: r })}
                className={`min-h-10 rounded-xl text-sm font-semibold ${m.role === r ? "bg-tinta text-white dark:bg-azafran dark:text-tinta" : ""}`}>{t(`familia.rol_${r}` as Key)}</button>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset className="mt-5">
        <legend className="mb-2 font-semibold">{t("familia.color")}</legend>
        <div className="flex flex-wrap gap-2">
          {MEMBER_COLORS.map((c, i) => (
            <button key={c} type="button" onClick={() => set({ color: c })} aria-pressed={m.color === c} aria-label={t("familia.color_n", { n: i + 1 })}
              className={`h-11 w-11 rounded-full ${m.color === c ? "ring-4 ring-ink ring-offset-2 ring-offset-bg" : ""}`} style={{ background: c }} />
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-7">
        <legend className="text-[22px] font-extrabold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>{t("familia.alergenos")}</legend>
        <p className="mb-3 text-sm text-ink-soft">{t("familia.alergenos_texto")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ALLERGENS.map((a) => {
            const on = m.allergens.includes(a);
            return (
              <button key={a} type="button" aria-pressed={on} onClick={() => toggleAllergen(a)}
                className={`flex min-h-14 items-center gap-2.5 rounded-[18px] border-[2.5px] px-3 text-left font-semibold leading-tight ${
                  on ? "border-tinta bg-tomate text-white shadow-[3px_3px_0_#24122B] dark:border-tomate" : "border-line bg-surface"}`}>
                <AllergenIcon allergen={a} size={26} className="shrink-0" />{allergenName(a)}
                {on && <Icon name="check" size={18} className="ml-auto shrink-0" />}
              </button>
            );
          })}
        </div>
      </fieldset>

      {m.allergens.length > 0 && (
        <fieldset className="mt-6">
          <legend className="mb-1 font-semibold">{t("familia.gravedad")}</legend>
          <p className="mb-3 text-sm text-ink-soft">{t("familia.gravedad_texto")}</p>
          <ul className="space-y-3">
            {m.allergens.map((a) => (
              <li key={a}>
                <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold"><AllergenIcon allergen={a} size={18} />{allergenName(a)}</p>
                <div role="group" aria-label={t("familia.gravedad_de", { alergeno: allergenLower(a) })} className="grid grid-cols-3 gap-1 rounded-2xl border-2 border-line bg-surface p-1">
                  {SEVERITIES.map((s) => (
                    <button key={s} type="button" aria-pressed={m.severity[a] === s} onClick={() => set({ severity: { ...m.severity, [a]: s } })}
                      className={`min-h-10 rounded-xl text-[13.5px] font-semibold ${m.severity[a] === s ? (s === "anaphylaxis" ? "bg-tomate text-white" : "bg-tinta text-white dark:bg-azafran dark:text-tinta") : ""}`}>
                      {t(`gravedad.${s}` as Key)}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <Field label={t("familia.evitar_otros")} htmlFor="m-custom" hint={t("familia.evitar_otros_texto")}>
        <div className="flex gap-2">
          <input id="m-custom" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }}
            placeholder={t("familia.evitar_ejemplo")} className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-4 placeholder:text-ink-soft" />
          <Btn kind="secondary" onClick={addCustom}>{t("familia.anadir")}</Btn>
        </div>
        {m.custom_exclusions.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {m.custom_exclusions.map((c) => (
              <li key={c}><button type="button" onClick={() => set({ custom_exclusions: m.custom_exclusions.filter((x) => x !== c) })}
                aria-label={t("familia.quitar", { termino: c })} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-line bg-surface px-3 font-semibold">
                {c}<Icon name="close" size={16} /></button></li>
            ))}
          </ul>
        )}
      </Field>

      <Groups value={m.groups ?? []} onChange={(groups) => set({ groups })} />

      <fieldset className="mt-7">
        <legend className="text-[22px] font-extrabold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>{t("familia.contactos")}</legend>
        <p className="mb-3 text-sm text-ink-soft">{t("familia.contactos_texto")}</p>
        <ul className="space-y-2">
          {m.contacts.map((c, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)_2.75rem] gap-2">
              <input aria-label={t("familia.contacto_nombre")} placeholder={t("familia.contacto_nombre")} value={c.name}
                onChange={(e) => set({ contacts: m.contacts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                className="min-h-12 w-full rounded-2xl border-2 border-line bg-surface px-3 placeholder:text-ink-soft" />
              <input aria-label={t("familia.contacto_telefono")} placeholder={t("familia.contacto_telefono")} value={c.phone} type="tel" inputMode="tel"
                onChange={(e) => set({ contacts: m.contacts.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) })}
                className="min-h-12 w-full rounded-2xl border-2 border-line bg-surface px-3 placeholder:text-ink-soft" />
              <button type="button" onClick={() => set({ contacts: m.contacts.filter((_, j) => j !== i) })} aria-label={t("comun.borrar")}
                className="grid h-12 w-11 shrink-0 place-items-center"><Icon name="trash" size={20} /></button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => set({ contacts: [...m.contacts, { name: "", phone: "" }] })}
          className="mt-2 flex min-h-11 items-center gap-1.5 font-semibold underline decoration-2 underline-offset-4"><Icon name="plus" size={18} />{t("familia.anadir_contacto")}</button>
      </fieldset>

      <Field label={t("familia.instrucciones")} htmlFor="m-notes" hint={t("familia.instrucciones_texto")}>
        <textarea id="m-notes" rows={4} value={m.caregiver_notes} onChange={(e) => set({ caregiver_notes: e.target.value })}
          className="w-full rounded-2xl border-2 border-line bg-surface p-3 leading-relaxed" />
      </Field>

      <div className="sticky bottom-24 z-30 mt-8 grid grid-cols-[1fr_auto] gap-2">
        <Btn icon="check" onClick={save}>{t("comun.guardar")}</Btn>
        <Btn kind="ghost" onClick={() => go("familia")} className="bg-bg">{t("comun.cancelar")}</Btn>
      </div>
      {existing && (
        <div className="mt-6 text-center">
          <Btn kind={confirmDelete ? "danger" : "ghost"} icon="trash" onClick={() => {
            if (!confirmDelete) { setConfirmDelete(true); return; }
            removeMember(existing.id); toast(t("familia.borrado", { nombre: existing.name })); go("familia", { replace: true });
          }}>{confirmDelete ? t("familia.confirmar_borrar", { nombre: existing.name }) : t("familia.borrar")}</Btn>
        </div>
      )}
    </div>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mt-5">
      <label htmlFor={htmlFor} className="mb-1.5 block font-semibold">{label}</label>
      {hint && <p className="-mt-1 mb-2 text-sm text-ink-soft">{hint}</p>}
      {children}
    </div>
  );
}

/** Tags like «Casa» or «Clase 3ºB»: existing family groups as toggles, plus a field for a new one. */
function Groups({ value, onChange }: { value: string[]; onChange: (g: string[]) => void }) {
  const all = groupsOf(useStore((s) => s.members));
  const [draft, setDraft] = useState("");
  const options = [...all, ...value.filter((g) => !all.some((x) => personKey(x) === personKey(g)))];
  const has = (g: string) => value.some((x) => personKey(x) === personKey(g));
  const add = () => { const g = draft.trim(); if (g && !has(g)) onChange([...value, g]); setDraft(""); };
  return (
    <Field label={t("familia.grupos")} htmlFor="m-group" hint={t("familia.grupos_texto")}>
      {options.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {options.map((g) => (
            <li key={g}><button type="button" aria-pressed={has(g)} onClick={() => onChange(has(g) ? value.filter((x) => personKey(x) !== personKey(g)) : [...value, g])}
              aria-label={has(g) ? t("familia.quitar_grupo", { grupo: g }) : t("familia.anadir_grupo", { grupo: g })}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 px-3 font-semibold ${has(g) ? "border-ink bg-ink text-bg" : "border-line bg-surface"}`}>
              {has(g) && <Icon name="check" size={16} />}{g}</button></li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input id="m-group" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder={t("familia.grupo_ejemplo")} className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-4 placeholder:text-ink-soft" />
        <Btn kind="secondary" onClick={add}>{t("familia.anadir")}</Btn>
      </div>
    </Field>
  );
}

import { useState } from "react";
import type { ProfilesStore } from "../lib/useProfiles";
import type { Profile } from "../types";
import { ALLERGEN_LABELS, EU14, PROFILE_COLORS, allergenName } from "../lib/labels";

type Draft = Omit<Profile, "id" | "created_at" | "updated_at">;
const EMPTY: Draft = { name: "", role: "child", allergens: [], custom_exclusions: [], notes: "", color: PROFILE_COLORS[1] };

export function ProfilesView({ store, sensitivity, setSensitivity }: {
  store: ProfilesStore; sensitivity: string; setSensitivity: (s: string) => void;
}) {
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);

  if (editing) {
    return <ProfileEditor initial={editing.draft} isNew={!editing.id} onCancel={() => setEditing(null)}
      onDelete={editing.id ? async () => { await store.remove(editing.id!); setEditing(null); } : undefined}
      onSave={async (d) => { editing.id ? await store.update(editing.id, d) : await store.create(d); setEditing(null); }} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl">Family</h1>
        <p className="mt-1 text-ink-soft">Each scan is checked against everyone switched on here. Results name the person a trigger affects.</p>
        {!store.online && <p className="mt-2 text-sm text-caution-ink">Offline: changes are saved on this device and will sync when the scanner service is reachable.</p>}
      </div>

      <ul className="space-y-3">
        {store.profiles.map((p) => {
          const on = store.activeIds.includes(p.id);
          return (
            <li key={p.id} className="rounded-[3px] border border-rule bg-sheet">
              <div className="flex items-start gap-3 p-4">
                <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: p.color }} />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-xl">{p.name} <span className="font-sans text-sm text-ink-faint">{p.role === "child" ? "child" : "adult"}</span></p>
                  <p className="mt-1 text-sm">{p.allergens.length ? p.allergens.map(allergenName).join(", ") : <span className="text-ink-faint">No EU allergens selected</span>}</p>
                  {p.custom_exclusions.length > 0 && <p className="text-sm text-ink-soft">Also avoiding: {p.custom_exclusions.join(", ")}</p>}
                  {p.notes && <p className="mt-1 text-xs text-ink-faint">{p.notes}</p>}
                </div>
                <button onClick={() => setEditing({ id: p.id, draft: { ...p } })} className="text-sm font-medium underline underline-offset-2">Edit</button>
              </div>
              <label className="flex items-center justify-between border-t border-rule px-4 py-2.5 text-sm">
                Include in scans
                <input type="checkbox" checked={on} onChange={() => store.toggleActive(p.id)} className="h-5 w-5 accent-[#14281D]" />
              </label>
            </li>
          );
        })}
      </ul>
      <button onClick={() => setEditing({ id: null, draft: { ...EMPTY } })} className="w-full rounded-[3px] border-2 border-dashed border-rule-strong py-3 font-medium">Add a family member</button>

      <fieldset className="space-y-2 border-t border-rule pt-5">
        <legend className="font-display text-xl">How cautious should results be?</legend>
        {[["maximum", "Maximum caution", "Unclear ingredients such as “flavourings” or unreadable words count as possible triggers."],
          ["standard", "Standard", "Unclear ingredients are listed for you to check but don't change the result."]].map(([v, t, d]) => (
          <label key={v} className={`flex gap-3 rounded-[3px] border p-3 ${sensitivity === v ? "border-ink bg-sheet" : "border-rule"}`}>
            <input type="radio" name="sens" value={v} checked={sensitivity === v} onChange={() => setSensitivity(v)} className="mt-1 accent-[#14281D]" />
            <span><span className="font-medium">{t}</span><br /><span className="text-sm text-ink-soft">{d}</span></span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

function ProfileEditor({ initial, isNew, onSave, onCancel, onDelete }: {
  initial: Draft; isNew: boolean; onSave: (d: Draft) => Promise<void>; onCancel: () => void; onDelete?: () => Promise<void>;
}) {
  const [d, setD] = useState<Draft>(initial);
  const [exclusion, setExclusion] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const toggle = (a: string) => setD({ ...d, allergens: d.allergens.includes(a) ? d.allergens.filter((x) => x !== a) : [...d.allergens, a] });
  const addExclusion = () => {
    const t = exclusion.trim();
    if (t && !d.custom_exclusions.some((x) => x.toLowerCase() === t.toLowerCase())) setD({ ...d, custom_exclusions: [...d.custom_exclusions, t] });
    setExclusion("");
  };

  return (
    <form className="space-y-6" onSubmit={async (e) => { e.preventDefault(); setSaving(true); await onSave(d); }}>
      <h1 className="text-3xl">{isNew ? "Add a family member" : `Edit ${initial.name}`}</h1>
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <label className="block text-sm">Name
          <input required maxLength={60} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })}
            className="mt-1 block w-full rounded-[3px] border border-rule-strong bg-sheet px-3 py-2.5 text-base" />
        </label>
        <fieldset className="text-sm">
          <legend>Who</legend>
          <div className="mt-1 flex rounded-[3px] border border-rule-strong">
            {(["child", "adult"] as const).map((r) => (
              <button type="button" key={r} onClick={() => setD({ ...d, role: r })} aria-pressed={d.role === r}
                className={`px-4 py-2.5 ${d.role === r ? "bg-ink text-paper" : ""}`}>{r === "child" ? "Child" : "Adult"}</button>
            ))}
          </div>
        </fieldset>
      </div>
      <fieldset className="text-sm">
        <legend>Colour</legend>
        <div className="mt-2 flex gap-2">
          {PROFILE_COLORS.map((c) => (
            <button type="button" key={c} onClick={() => setD({ ...d, color: c })} aria-label={`Colour ${c}`} aria-pressed={d.color === c}
              className={`h-8 w-8 rounded-full border-2 ${d.color === c ? "border-ink ring-2 ring-ink ring-offset-2 ring-offset-paper" : "border-paper"}`} style={{ background: c }} />
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-display text-xl">EU allergens</legend>
        <p className="mb-3 text-sm text-ink-soft">Each one also covers its hidden names, for example casein and whey for milk.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {EU14.map((a) => {
            const on = d.allergens.includes(a);
            return (
              <button type="button" key={a} onClick={() => toggle(a)} aria-pressed={on}
                className={`rounded-[3px] border px-3 py-2.5 text-left text-sm ${on ? "border-ink bg-ink text-paper" : "border-rule-strong bg-sheet"}`}>
                <span className="font-medium">{ALLERGEN_LABELS[a].en}</span>
                <span className={`block text-xs ${on ? "text-paper/75" : "text-ink-faint"}`}>{ALLERGEN_LABELS[a].es}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-display text-xl">Other ingredients to avoid</legend>
        <p className="mb-3 text-sm text-ink-soft">Anything outside the EU list, like kiwi or pine nuts. Matched in English or Spanish, as you type it.</p>
        <div className="flex gap-2">
          <input value={exclusion} onChange={(e) => setExclusion(e.target.value)} placeholder="e.g. kiwi"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addExclusion(); } }}
            className="min-w-0 flex-1 rounded-[3px] border border-rule-strong bg-sheet px-3 py-2.5" aria-label="Ingredient to avoid" />
          <button type="button" onClick={addExclusion} className="rounded-[3px] border border-ink px-4">Add</button>
        </div>
        {d.custom_exclusions.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {d.custom_exclusions.map((x) => (
              <li key={x} className="flex items-center gap-2 rounded-full border border-ink px-3 py-1 text-sm">{x}
                <button type="button" aria-label={`Remove ${x}`} onClick={() => setD({ ...d, custom_exclusions: d.custom_exclusions.filter((y) => y !== x) })}>×</button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <label className="block text-sm">Notes (only for you)
        <textarea rows={2} maxLength={300} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })}
          className="mt-1 block w-full rounded-[3px] border border-rule-strong bg-sheet px-3 py-2" />
      </label>

      <div className="flex gap-2">
        <button disabled={saving || !d.name.trim()} className="flex-1 rounded-[3px] bg-ink py-3 font-medium text-paper">{isNew ? "Add to family" : "Save changes"}</button>
        <button type="button" onClick={onCancel} className="rounded-[3px] border border-ink px-5 py-3">Cancel</button>
      </div>
      {onDelete && (
        confirmDelete ? (
          <div className="rounded-[3px] border-2 border-danger p-3 text-sm">
            <p>Remove {initial.name} from your family? This can't be undone.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={onDelete} className="rounded-[3px] bg-danger px-4 py-2 font-medium text-white">Remove {initial.name}</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-[3px] border border-ink px-4 py-2">Keep</button>
            </div>
          </div>
        ) : <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm text-danger underline underline-offset-2">Remove {initial.name}</button>
      )}
    </form>
  );
}

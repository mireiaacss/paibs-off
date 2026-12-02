import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { Profile } from "../types";

/**
 * Family profiles: SQLite on the server is the source of record, localStorage keeps a
 * copy so profiles work offline. Edits made while offline are queued and pushed through
 * /api/profiles/sync (last write wins) on the next successful load.
 */
const KEY = "labelcheck.profiles.v1";
const PENDING = "labelcheck.profiles.pending.v1";
const ACTIVE = "labelcheck.activeProfiles.v1";

type Draft = Omit<Profile, "id" | "created_at" | "updated_at">;
interface Pending { dirty: boolean; deleted: string[] }

const read = <T,>(k: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return fallback; }
};
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
const now = () => new Date().toISOString().slice(0, 19) + "+00:00";
const localId = () => "local" + Math.random().toString(36).slice(2, 9);

export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>(() => read(KEY, []));
  const [activeIds, setActiveIds] = useState<string[]>(() => read(ACTIVE, []));
  const [online, setOnline] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const save = useCallback((list: Profile[]) => { setProfiles(list); write(KEY, list); }, []);
  const markPending = (p: Partial<Pending>) => {
    const cur = read<Pending>(PENDING, { dirty: false, deleted: [] });
    write(PENDING, { dirty: p.dirty ?? cur.dirty, deleted: [...cur.deleted, ...(p.deleted ?? [])] });
  };

  const refresh = useCallback(async () => {
    try {
      const pending = read<Pending>(PENDING, { dirty: false, deleted: [] });
      const list = pending.dirty || pending.deleted.length
        ? await api.profiles.sync(read<Profile[]>(KEY, []), pending.deleted)
        : await api.profiles.list();
      write(PENDING, { dirty: false, deleted: [] });
      save(list);
      setOnline(true);
      setActiveIds((ids) => {
        const valid = ids.filter((id) => list.some((p) => p.id === id));
        const next = valid.length ? valid : list.filter((p) => p.role === "child").map((p) => p.id);
        write(ACTIVE, next);
        return next;
      });
    } catch {
      setOnline(false);
    } finally {
      setLoaded(true);
    }
  }, [save]);

  useEffect(() => { void refresh(); }, [refresh]);

  const create = async (d: Draft) => {
    try {
      const p = await api.profiles.create(d);
      save([...profiles, p]);
      toggleActive(p.id, true);
      return p;
    } catch {
      const p: Profile = { ...d, id: localId(), created_at: now(), updated_at: now() };
      save([...profiles, p]);
      markPending({ dirty: true });
      setOnline(false);
      toggleActive(p.id, true);
      return p;
    }
  };

  const update = async (id: string, d: Draft) => {
    try {
      const p = await api.profiles.update(id, d);
      save(profiles.map((x) => (x.id === id ? p : x)));
    } catch {
      save(profiles.map((x) => (x.id === id ? { ...x, ...d, updated_at: now() } : x)));
      markPending({ dirty: true });
      setOnline(false);
    }
  };

  const remove = async (id: string) => {
    try { await api.profiles.remove(id); } catch { markPending({ deleted: [id] }); setOnline(false); }
    save(profiles.filter((x) => x.id !== id));
    setActiveIds((ids) => { const n = ids.filter((i) => i !== id); write(ACTIVE, n); return n; });
  };

  const toggleActive = (id: string, on?: boolean) =>
    setActiveIds((ids) => {
      const has = ids.includes(id);
      const next = (on ?? !has) ? (has ? ids : [...ids, id]) : ids.filter((i) => i !== id);
      write(ACTIVE, next);
      return next;
    });

  const active = profiles.filter((p) => activeIds.includes(p.id));
  return { profiles, active, activeIds, online, loaded, create, update, remove, toggleActive, refresh };
}
export type ProfilesStore = ReturnType<typeof useProfiles>;

"""
Stale and changed records (A5).

Open Food Facts keeps every edit of a product (`?rev=N`, checked with real requests: Nutella is
at rev 1053). We use that history, plus our own snapshots, to tell the parent when a record
changed or may be out of date:

  * snapshot diff   every live lookup is stored; if the allergen/trace tags differ from what we
                    saw last time, say what changed and when ("milk was added since 3 May").
  * OFF history     on demand, a binary search over revisions finds the latest revision whose
                    allergen/trace tags differ from today's (about 11 requests, cached forever).
                    Binary search finds *a* change point; if tags flipped back and forth it reports
                    the boundary it lands on, and says so.
  * record age      last edit more than STALE_YEARS ago.
  * offline copy    the record came from our cache or the bundled snapshot, not live.
  * label check     the photo of the physical label disagrees with the record (crosscheck.py).
None of this ever lowers a verdict: it only adds a badge with reasons.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone

from . import db, off_client
from .crosscheck import ingredient_similarity
from .ontology import get_ontology

STALE_YEARS = 3
MAX_HISTORY_REQUESTS = 14


def _label(tag: str) -> tuple[str, str]:
    onto = get_ontology()
    for k, v in onto.allergens.items():
        if v["off_tag"] == tag:
            return v["label_en"].split(" (")[0].lower(), v["label_es"].lower()
    t = tag.split(":", 1)[-1].replace("-", " ")
    return t, t


def _date(ts) -> str | None:
    return datetime.fromtimestamp(ts, timezone.utc).date().isoformat() if ts else None


def diff(old: dict, new: dict) -> dict:
    oa, na = set(old.get("allergens_tags") or []), set(new.get("allergens_tags") or [])
    ot, nt = set(old.get("traces_tags") or []), set(new.get("traces_tags") or [])
    sim = ingredient_similarity(old.get("ingredients_text") or "", new.get("ingredients_text") or "")
    return {"allergens_added": sorted(na - oa), "allergens_removed": sorted(oa - na),
            "traces_added": sorted(nt - ot), "traces_removed": sorted(ot - nt),
            "ingredients_changed": bool(old.get("ingredients_text")) and bool(new.get("ingredients_text"))
                                   and sim < 0.9, "ingredient_similarity": sim}


def _changed(d: dict) -> bool:
    return any(d[k] for k in ("allergens_added", "allergens_removed", "traces_added", "traces_removed"))


def describe(d: dict, when: str | None) -> tuple[str, str]:
    en, es = [], []
    for key, v_en, v_es in (("allergens_added", "added to the allergens", "añadido a los alérgenos"),
                            ("allergens_removed", "removed from the allergens", "quitado de los alérgenos"),
                            ("traces_added", "added to the may-contain list", "añadido a «puede contener»"),
                            ("traces_removed", "removed from the may-contain list", "quitado de «puede contener»")):
        if d[key]:
            names = [_label(t) for t in d[key]]
            en.append(f"{', '.join(n[0] for n in names)} {v_en}")
            es.append(f"{', '.join(n[1] for n in names)}: {v_es}")
    if d.get("ingredients_changed"):
        en.append("the ingredient list was rewritten")
        es.append("la lista de ingredientes cambió")
    since_en, since_es = (f" (change dated {when})", f" (cambio del {when})") if when else ("", "")
    return "; ".join(en).capitalize() + since_en + ".", "; ".join(es).capitalize() + since_es + "."


def snapshot_check(product: dict) -> dict | None:
    """Compare a live record with our last snapshot of it, then store it. Returns a change or None."""
    if not product.get("found") or product.get("source") != "live":
        return None
    code = product["barcode"]
    prev = db.latest_snapshot(code)
    change = None
    if prev is not None:
        d = diff(prev, product)
        if _changed(d) or d["ingredients_changed"]:
            en, es = describe(d, prev["fetched_at"][:10])
            change = {**d, "since": prev["fetched_at"], "previous_rev": prev.get("rev"),
                      "message_en": f"Since we last looked this product up on {prev['fetched_at'][:10]}: {en}",
                      "message_es": f"Desde la última consulta ({prev['fetched_at'][:10]}): {es}"}
    if prev is None or change or prev.get("rev") != product.get("rev"):
        db.add_snapshot(code, product)
    return change


def history(code: str, current: dict, budget_s: float = 20.0) -> dict:
    """Find the most recent OFF revision where the allergen/trace tags changed (binary search).

    Invariant: revision `hi` has today's tags, revision `lo` does not (or predates allergen fields).
    """
    cur_rev = current.get("rev")
    if not cur_rev or cur_rev < 2:
        return {"status": "no_history", "message_en": "Open Food Facts has no earlier versions of this record.",
                "message_es": "Open Food Facts no tiene versiones anteriores de esta ficha."}
    key = lambda p: (tuple(sorted(p.get("allergens_tags") or [])), tuple(sorted(p.get("traces_tags") or [])))
    t0 = time.perf_counter()

    def rev(r: int):
        while True:
            try:
                return off_client.get_revision(code, r)
            except off_client.RateLimited as e:
                if time.perf_counter() - t0 + e.retry_after > budget_s:
                    raise
                time.sleep(e.retry_after)

    try:
        return _search(code, current, cur_rev, key, rev, t0)
    except off_client.RateLimited as e:
        return {"status": "partial", "retry_after": e.retry_after, "requests_cached": True,
                "message_en": f"Open Food Facts limits how fast its history can be read. Try again in {e.retry_after} s; "
                              "the versions already read are saved, so the search continues where it stopped.",
                "message_es": f"Open Food Facts limita la lectura del historial. Vuelve a intentarlo en {e.retry_after} s; "
                              "las versiones ya leídas se guardan y la búsqueda continuará."}


def _search(code, current, cur_rev, key, rev, t0) -> dict:
    target = key(current)
    first = rev(1)
    n = 1
    if first is not None and first["has_allergen_fields"] and key(first) == target:
        return {"status": "unchanged", "requests": n,
                "message_en": "The allergen tags are the same as in the first version of the record.",
                "message_es": "Las etiquetas de alérgenos son las mismas que en la primera versión de la ficha."}
    lo, hi, before = 1, cur_rev, (first if first and first["has_allergen_fields"] else None)
    while hi - lo > 1 and n < MAX_HISTORY_REQUESTS:
        mid = (lo + hi) // 2
        p = rev(mid)
        n += 1
        if p is not None and p["has_allergen_fields"] and key(p) == target:
            hi = mid
        else:
            lo = mid
            if p is not None and p["has_allergen_fields"]:
                before = p
    after = rev(hi) or current
    n += 1
    when = _date(after.get("last_modified_t"))
    base = {"changed_at_rev": hi, "before_rev": lo, "date": when, "requests": n, "exact": hi - lo == 1,
            "seconds": round(time.perf_counter() - t0, 2),
            "method": "binary search over revisions: finds one change point, not every edit"}
    if before is None:
        return {"status": "stable_since", **base,
                "message_en": f"The allergen tags have been as they are today since {when or f'revision {hi}'}; "
                              "older versions predate allergen tagging.",
                "message_es": f"Las etiquetas de alérgenos son como hoy desde {when or f'la revisión {hi}'}; "
                              "las versiones anteriores no tenían etiquetas de alérgenos."}
    d = diff(before, after)
    en, es = describe(d, when)
    return {"status": "changed", **base, **d,
            "message_en": f"Open Food Facts edit history: {en}", "message_es": f"Historial de Open Food Facts: {es}"}


def assess(product: dict | None, crosscheck: dict | None, snapshot_change: dict | None) -> dict | None:
    """The 'this record may be outdated' badge: a list of reasons, never a change of verdict."""
    if not product or not product.get("found"):
        return None
    reasons = []
    if crosscheck and crosscheck.get("status") == "disagree":
        reasons.append({"code": "label_disagrees", "severity": "high",
                        "en": "The photo of the label lists different allergens from the database record.",
                        "es": "La foto de la etiqueta muestra alérgenos distintos a los de la ficha."})
    elif crosscheck and crosscheck.get("status") == "text_differs":
        reasons.append({"code": "label_text_differs", "severity": "medium",
                        "en": "The ingredient wording on the label differs from the database: the recipe may have changed.",
                        "es": "El texto de la etiqueta difiere de la ficha: la receta puede haber cambiado."})
    if snapshot_change:
        reasons.append({"code": "changed_since_last_lookup", "severity": "high" if _changed(snapshot_change) else "medium",
                        "en": snapshot_change["message_en"], "es": snapshot_change["message_es"]})
    ts = product.get("last_modified_t")
    age_days = int((time.time() - ts) / 86400) if ts else None
    if age_days is not None and age_days > 365 * STALE_YEARS:
        reasons.append({"code": "old_record", "severity": "medium",
                        "en": f"The record was last edited {age_days // 365} years ago ({_date(ts)}).",
                        "es": f"La ficha se editó por última vez hace {age_days // 365} años ({_date(ts)})."})
    if product.get("source") in ("cache", "snapshot", "index"):
        reasons.append({"code": "offline_copy", "severity": "low",
                        "en": "Shown from a saved copy, not the live database.",
                        "es": "Se muestra una copia guardada, no la base de datos en vivo."})
    return {"possibly_outdated": any(r["severity"] in ("high", "medium") for r in reasons), "reasons": reasons,
            "last_modified": _date(ts), "age_days": age_days, "rev": product.get("rev"),
            "history_available": bool(product.get("rev") and product["rev"] > 1)}

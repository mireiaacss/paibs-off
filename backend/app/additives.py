"""
E-number explainer backed by data/additives/e_numbers.json (705 entries built from
the Open Food Facts additives taxonomy + curated allergen/labelling notes).

Explanations are neutral and evidence-based: technological function, EFSA
re-evaluation status, allergen links and EU labelling rules. No scare scores.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache

from . import settings
from .text import normalize

E_RE = re.compile(r"(?<![a-z0-9])e[\s\-]?(\d{3,4})([a-d]|iv|v|i{1,3})?(?![a-z0-9])")


@lru_cache(maxsize=1)
def taxonomy() -> dict:
    with open(settings.ADDITIVES_PATH, encoding="utf-8") as fh:
        return json.load(fh)["additives"]


GENERIC_NAMES = {"lecitinas", "lecithins", "caramelo", "caramel", "colorante", "colour", "carbonatos", "carbonates"}


@lru_cache(maxsize=1)
def _name_index() -> list[tuple[re.Pattern, str]]:
    idx = {}
    for code, rec in taxonomy().items():
        if re.search(r"[a-z]$", code) and code[:-1] in taxonomy():
            continue  # prefer the parent code for name matches
        for name in (rec.get("name_en"), rec.get("name_es")):
            n = normalize(name or "")
            if len(n) >= 7 and not re.match(r"e\d", n):
                if n not in GENERIC_NAMES and n not in idx:
                    idx[n] = code
    items = sorted(idx.items(), key=lambda kv: -len(kv[0]))
    return [(re.compile(rf"(?<![a-z]){re.escape(n)}(?![a-z])"), c) for n, c in items]


def canonical(number: str, suffix: str | None) -> str:
    return "E" + number + (suffix or "").lower()


def lookup(code: str) -> dict | None:
    code = code.strip()
    m = re.fullmatch(r"[Ee][\s\-]?(\d{3,4})([a-zA-Z]*)", code)
    if not m:
        return None
    tax = taxonomy()
    c = canonical(m.group(1), m.group(2))
    return tax.get(c) or tax.get("E" + m.group(1))


def attention_level(rec: dict) -> str:
    link = (rec.get("allergen_link") or {}).get("relation")
    tag = rec.get("regulatory_tag")
    if link in ("is_allergen", "derived_from") or tag in ("annex_v_warning", "not_authorised_eu"):
        return "attention"
    if link in ("may_derive", "process_residue") or tag in ("phenylalanine_warning", "laxative_warning") \
            or rec.get("efsa_overexposure_risk") in ("high", "moderate") or rec.get("origin_note_en"):
        return "note"
    return "info"


def explain(code: str, rec: dict | None, matched: str = "") -> dict:
    if rec is None:
        return {"code": code, "known": False, "name_en": "Not in the EU additive list we use",
                "name_es": "No figura en la lista de aditivos de la UE que usamos", "functions": [],
                "attention": "note", "matched": matched,
                "explanation_en": f"{code} is not in our 705-entry EU additive taxonomy. It may be a misprint or "
                                  "a non-EU code; check the label or ask the manufacturer.",
                "explanation_es": f"{code} no está en nuestra taxonomía de 705 aditivos de la UE. Puede ser una "
                                  "errata o un código no europeo; consulte la etiqueta o al fabricante."}
    funcs = ", ".join(f.replace("-", " ") for f in rec.get("functions", [])) or "additive"
    funcs_es = ", ".join(rec.get("functions_es", [])) or "aditivo"
    en = [f"{rec['name_en']} ({rec['code']}) is used as: {funcs}."]
    es = [f"{rec['name_es']} ({rec['code']}) se usa como: {funcs_es}."]
    if rec.get("efsa_evaluation_date"):
        en.append(f"EFSA re-evaluated it on {rec['efsa_evaluation_date']}.")
        es.append(f"La EFSA lo reevaluó el {rec['efsa_evaluation_date']}.")
        risk = rec.get("efsa_overexposure_risk")
        if risk in ("high", "moderate"):
            en.append(f"EFSA estimated a {risk} likelihood that some population groups exceed the acceptable daily intake.")
            es.append("La EFSA estimó una probabilidad " + ("alta" if risk == "high" else "moderada") +
                      " de que algunos grupos superen la ingesta diaria admisible.")
    link = rec.get("allergen_link")
    if link:
        en.append(link["note_en"])
        es.append(link["note_es"])
    for k_en, k_es in (("eu_labelling_en", "eu_labelling_es"), ("origin_note_en", "origin_note_es")):
        if rec.get(k_en):
            en.append(rec[k_en])
            es.append(rec[k_es])
    return {"code": rec["code"], "known": True, "name_en": rec["name_en"], "name_es": rec["name_es"],
            "functions": rec.get("functions", []), "efsa_evaluation_date": rec.get("efsa_evaluation_date"),
            "efsa_evaluation_url": rec.get("efsa_evaluation_url"),
            "efsa_overexposure_risk": rec.get("efsa_overexposure_risk"),
            "allergen_link": link, "regulatory_tag": rec.get("regulatory_tag"),
            "attention": attention_level(rec), "matched": matched,
            "explanation_en": " ".join(en), "explanation_es": " ".join(es)}


ORDER = {"attention": 0, "note": 1, "info": 2}


def find_additives(text: str, off_additives_tags: list | None = None) -> list[dict]:
    """Every additive in the text (E-numbers and names) and in OFF additive tags, explained."""
    norm = normalize(text or "")
    found: dict[str, str] = {}
    for m in E_RE.finditer(norm):
        code = canonical(m.group(1), m.group(2))
        found.setdefault(code, m.group(0))
    masked = E_RE.sub(" ", norm)
    for rx, code in _name_index():
        mm = rx.search(masked)
        if mm:
            found.setdefault(code, mm.group(0))
            masked = masked[:mm.start()] + " " * (mm.end() - mm.start()) + masked[mm.end():]
    for tag in off_additives_tags or []:
        m = re.fullmatch(r"en:e(\d{3,4})([a-z]*)", tag)
        if m:
            found.setdefault(canonical(m.group(1), m.group(2)), tag)
    out, seen = [], set()
    for code, matched in found.items():
        rec = lookup(code)
        key = rec["code"] if rec else code
        if key in seen:
            continue
        seen.add(key)
        out.append(explain(code, rec, matched))
    out.sort(key=lambda a: (ORDER[a["attention"]], a["code"]))
    return out

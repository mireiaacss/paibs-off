"""
B1: optional "hidden trace risk" hint (numpy only; trained offline by scripts/train_trace_model.py).

Given the ingredients section (may-contain sentences removed), the categories and the brand, it
estimates the probability that a product carries an undeclared-here "may contain" warning for 7
allergens. It is shown only as an amber hint for the family's allergens the resolver did NOT
flag, and only above a threshold chosen on validation data for precision >= 0.70. It can never
remove or downgrade a warning, and the verdict does not read it.

The model file is plain arrays (data/models/trace_risk.npz), so the backend needs no
scikit-learn; a parity check against scikit-learn runs at training time.
If the file is missing the hint is simply absent.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter
from functools import lru_cache

import numpy as np

from . import settings

PATH = settings.DATA_DIR / "models" / "trace_risk.npz"
TOKEN = re.compile(r"(?u)\b\w\w+\b")   # scikit-learn's default token_pattern


@lru_cache(maxsize=1)
def load() -> dict | None:
    try:
        z = np.load(PATH, allow_pickle=False)
    except (OSError, ValueError):
        return None
    meta = json.loads(str(z["meta"]))
    terms = [str(t) for t in z["terms"]]
    return {"meta": meta, "index": {t: i for i, t in enumerate(terms)}, "idf": z["idf"],
            "cats": {c: i for i, c in enumerate(str(c) for c in z["categories"])},
            "brands": {str(b): i for i, b in enumerate(z["brands"])},   # lower-case tags (as trained)
            "W": z["coef"], "b": z["intercept"], "thr": z["threshold"]}


def brand_tag(brands: str) -> str:
    """OFF-style tag of the first brand ("LU, Prince" -> "xx:lu"), matched case-insensitively."""
    import unicodedata
    first = (brands or "").split(",")[0].strip().lower()
    first = "".join(c for c in unicodedata.normalize("NFKD", first) if not unicodedata.combining(c))
    slug = re.sub(r"[^a-z0-9]+", "-", first).strip("-")
    return f"xx:{slug}" if slug else ""


def _features(m: dict, text: str, cats: list[str], brand: str) -> np.ndarray:
    toks = TOKEN.findall(text.lower())
    grams = toks + [f"{a} {b}" for a, b in zip(toks, toks[1:])]
    nt, nc = len(m["index"]), len(m["cats"])
    x = np.zeros(nt + nc + len(m["brands"]), dtype=np.float32)
    for g, k in Counter(grams).items():
        j = m["index"].get(g)
        if j is not None:
            x[j] = (1.0 + math.log(k)) * m["idf"][j]
    norm = float(np.linalg.norm(x[:nt]))
    if norm:
        x[:nt] /= norm
    w = m["meta"]["side_weight"]
    for c in cats:
        j = m["cats"].get(c)
        if j is not None:
            x[nt + j] = w
    j = m["brands"].get((brand or "").lower())
    if j is not None:
        x[nt + nc + j] = w
    return x


def scores(text: str, cats: list[str], brand: str) -> dict | None:
    """Probability per allergen (no threshold applied); None if the model is not installed."""
    m = load()
    if m is None:
        return None
    from .sections import extract_ingredient_block, split_sections
    from .text import normalize
    clean = normalize(split_sections(extract_ingredient_block(text or ""))["ingredients"])
    if len(clean) < 10:
        return None
    z = m["W"] @ _features(m, clean, cats or [], brand) + m["b"]
    p = 1.0 / (1.0 + np.exp(-z))
    return {a: float(p[i]) for i, a in enumerate(m["meta"]["allergens"])}


def hints(text: str, cats: list[str], brand: str, restricted: set, flagged: set) -> list[dict]:
    """Amber hints for the family's unflagged allergens whose score passes the validated threshold."""
    m = load()
    s = scores(text, cats, brand) if m else None
    if not s:
        return []
    card = m["meta"].get("metrics_test", {})
    out = []
    for i, a in enumerate(m["meta"]["allergens"]):
        if a not in restricted or a in flagged or s[a] < float(m["thr"][i]):
            continue
        prec = (card.get(a) or {}).get("test_precision_at_threshold")
        out.append({"allergen": a, "score": round(s[a], 3), "tone": "amber",
                    "precision_on_test": prec,
                    "en": "Products like this one often carry a “may contain” warning for this allergen, and this "
                          "text has none. Check the pack.",
                    "es": "Productos parecidos a este suelen llevar un aviso «puede contener» para este alérgeno, "
                          "y este texto no lo tiene. Revisa el envase."})
    return out


def info() -> dict | None:
    m = load()
    return None if m is None else {k: v for k, v in m["meta"].items() if k != "metrics_test"}

"""
Semantic allergen & derivative resolver (multi-stage).

Stage 1  lexicon      EU-14 ontology: plain names + hidden derivatives (EN/ES, partial FR/CA),
                      with per-allergen false-friend masking (coconut, cocoa butter, buckwheat...).
Stage 2  e_number     E-numbers linked to allergens in the additive taxonomy (E220-E228, E1105, E966).
Stage 3  fuzzy        TF-IDF char n-gram similarity of every unrecognised word against the
                      ontology and the known-ingredient vocabulary. Recovers OCR damage
                      ("caselnato" -> caseinato -> Milk) and flags near-misses for review.
Stage 4  embedding    optional dense multilingual embeddings for still-unresolved phrases.
Stage 5  llm          optional LLM reasoner with a Pydantic schema; spans must exist verbatim.
Guardrail             "When in doubt, warn": ambiguous terms (aromas, lecitina, almidón...),
                      unknown E-numbers and any unparsed token become review flags.
"""
from __future__ import annotations

import re
from functools import lru_cache

from . import additives, llm, settings
from .embeddings import CharNgramEmbedder, get_dense_embedder
from .language import detect_language
from .ontology import get_ontology
from .schemas import AllergenFinding, AllergenReport, Evidence, ReviewFlag, StageTrace
from .sections import extract_ingredient_block, split_sections
from .text import Item, normalize, split_items, words

FUZZY_DETECT = 0.80     # >= : counted as a (flagged-uncertain) detection
FUZZY_REVIEW = 0.55     # >= : review flag naming the candidate allergen
VOCAB_MARGIN = 0.04
CONF = {"plain": 0.99, "derivative": 0.96, "regex": 0.98}


_OCR_FOLD = [("rn", "m"), ("vv", "w"), ("0", "o"), ("1", "l"), ("5", "s"), ("l", "i"), ("|", "i")]


def ocr_fold(s: str) -> str:
    """Collapse characters that OCR engines commonly confuse, so 'caselnato' == 'caseinato'."""
    for a, b in _OCR_FOLD:
        s = s.replace(a, b)
    return s


def edit_similarity(a: str, b: str) -> float:
    """1 - optimal-string-alignment distance / max length, on OCR-folded strings."""
    a, b = ocr_fold(a), ocr_fold(b)
    if a == b:
        return 1.0
    la, lb = len(a), len(b)
    if not la or not lb:
        return 0.0
    d = [[0] * (lb + 1) for _ in range(la + 1)]
    for i in range(la + 1):
        d[i][0] = i
    for j in range(lb + 1):
        d[0][j] = j
    for i in range(1, la + 1):
        for j in range(1, lb + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
    return 1 - d[la][lb] / max(la, lb)


@lru_cache(maxsize=1)
def _fuzzy_index():
    onto = get_ontology()
    labels: dict[str, tuple] = {}
    for key, ts in onto.terms.items():
        for t in ts:
            if t.kind == "regex":
                continue
            n = normalize(t.term)
            for cand in [n] + [w for w in words(n) if len(w) >= 4]:
                if cand in onto.stopwords or cand in onto.food_words:
                    continue
                labels.setdefault(cand, ("allergen", key, cand))
    for w in onto.food_words | onto.false_friend_words | onto.stopwords:
        if len(w) >= 4:
            labels.setdefault(w, ("vocab", None, w))
    emb = CharNgramEmbedder([ocr_fold(d) for d in labels])
    folded = {}
    for d in labels:
        folded.setdefault(ocr_fold(d), d)
    return emb, labels, folded


def fuzzy_candidates(word: str) -> tuple[tuple | None, float, float]:
    """Return (best allergen label, allergen similarity, best vocabulary similarity)."""
    emb, labels, folded = _fuzzy_index()
    best_a, sa, sv = None, 0.0, 0.0
    # Retrieve with char n-gram TF-IDF, re-rank with OCR-aware edit similarity
    for fdoc, ngram_sim in emb.nearest(ocr_fold(word), k=15):
        doc = folded[fdoc]
        kind = labels[doc]
        sim = max(edit_similarity(word, doc), ngram_sim)
        if kind[0] == "allergen" and sim > sa:
            best_a, sa = kind, sim
        elif kind[0] == "vocab" and sim > sv:
            sv = sim
    return best_a, sa, sv


def _lexical(item: Item) -> tuple[list[Evidence], str, set]:
    """Match ontology terms on one item. Returns evidence, residual text, false friends seen."""
    onto = get_ontology()
    ev, ff_seen = [], set()
    residual = item.norm
    for key, terms in onto.terms.items():
        masked = item.norm
        for ff in onto.false_friends:
            if key in ff.allergens and ff.regex.search(masked):
                ff_seen.add(ff.phrase)
                masked = ff.regex.sub(lambda m: " " * len(m.group(0)), masked)
                residual = ff.regex.sub(lambda m: " " * len(m.group(0)), residual)
        for t in terms:
            m = t.regex.search(masked)
            if m:
                ev.append(Evidence(allergen=key, section=item.section, span=item.original, matched_term=t.term,
                                   stage="e_number" if t.kind == "regex" else ("lexicon" if t.kind == "plain" else "derivative"),
                                   confidence=CONF[t.kind]))
                masked = t.regex.sub(lambda mm: " " * len(mm.group(0)), masked)
                residual = t.regex.sub(lambda mm: " " * len(mm.group(0)), residual)
        if item.norm.strip() in onto.whole_item_only and item.norm.strip() in [
                normalize(p) for p in onto.allergens[key]["plain"]]:
            ev.append(Evidence(allergen=key, section=item.section, span=item.original,
                               matched_term=item.norm, stage="lexicon", confidence=0.9))
            residual = ""
    return ev, residual, ff_seen


def _e_numbers(item: Item, ev: list, flags: list) -> str:
    residual = item.norm
    for m in additives.E_RE.finditer(item.norm):
        code = additives.canonical(m.group(1), m.group(2))
        rec = additives.lookup(code)
        residual = residual.replace(m.group(0), " ")
        if rec is None:
            flags.append(ReviewFlag(kind="unknown_additive", span=item.original, section=item.section,
                                    message=f"{code} is not in the EU additive list. Check what it is before use."))
            continue
        link = rec.get("allergen_link") or {}
        if link.get("relation") in ("is_allergen", "derived_from"):
            if not any(e.allergen == link["allergen"] and e.span == item.original for e in ev):
                ev.append(Evidence(allergen=link["allergen"], section=item.section, span=item.original,
                                   matched_term=rec["code"], stage="e_number", confidence=0.98,
                                   note=link["note_en"]))
    return residual


def _ambiguous(section_text: str, section: str, flags: list) -> None:
    norm = normalize(section_text)
    for rx, message, possible in get_ontology().ambiguous:
        m = rx.search(norm)
        if m:
            flags.append(ReviewFlag(kind="ambiguous", span=m.group(0).strip(), section=section,
                                    message=message, possible_allergens=possible, confidence=0.5))


def _unknown_words(residual: str) -> list[str]:
    onto = get_ontology()
    out = []
    for w in words(residual):
        w = w.strip("-")
        if len(w) < 3 or w in onto.vocabulary or w.isdigit() or re.fullmatch(r"e\d{3,4}[a-z]*", w):
            continue
        if w.endswith("s") and (w[:-1] in onto.vocabulary or w[:-2] in onto.vocabulary):
            continue
        out.append(w)
    return out


def analyze_ingredients(text: str, *, use_llm: bool = True, use_dense: bool = True) -> AllergenReport:
    stages: list[StageTrace] = []
    block = extract_ingredient_block(text or "")
    lang = detect_language(block)
    sec = split_sections(block)
    items = split_items(sec["ingredients"], "contains")
    for clause in sec["may_contain"]:
        items += split_items(clause, "may_contain")

    evidence: list[Evidence] = []
    flags: list[ReviewFlag] = []
    ff_all: set = set()
    unresolved: list[tuple[Item, str]] = []
    n_fuzzy = 0

    for item in items:
        ev, residual, ff = _lexical(item)
        ff_all |= ff
        residual = _e_numbers(Item(item.original, residual, item.section), ev, flags) if residual.strip() else residual
        evidence += ev
        item_has_allergen = bool(ev)
        for w in _unknown_words(residual):
            cand, sa, sv = fuzzy_candidates(w)
            if cand and sa >= FUZZY_DETECT and sa >= sv + VOCAB_MARGIN:
                n_fuzzy += 1
                evidence.append(Evidence(allergen=cand[1], section=item.section, span=item.original,
                                         matched_term=cand[2], stage="fuzzy", confidence=round(sa, 3),
                                         uncertain=True, note=f"'{w}' read as '{cand[2]}' (similarity {sa:.2f})"))
            elif cand and sa >= FUZZY_REVIEW and sa > sv:
                flags.append(ReviewFlag(kind="fuzzy_candidate", span=item.original, section=item.section,
                                        message=f"'{w}' resembles '{cand[2]}' ({cand[1]}). Check the label.",
                                        possible_allergens=[cand[1]], confidence=round(sa, 3)))
            elif sv >= FUZZY_DETECT:
                continue  # OCR variant of a known non-allergen word
            elif not item_has_allergen:
                unresolved.append((item, w))  # items already tied to an allergen are reported via that allergen
    stages.append(StageTrace(name="lexicon", status="ran", detail=f"{len(items)} items, {len(evidence)} ontology hits"))
    stages.append(StageTrace(name="fuzzy", status="ran", detail=f"{n_fuzzy} OCR-tolerant matches"))

    _ambiguous(sec["ingredients"], "contains", flags)

    # Stage 4: dense embeddings on unresolved words (optional)
    dense = get_dense_embedder() if use_dense else None
    still: list[tuple[Item, str]] = []
    if dense is not None and unresolved:
        onto = get_ontology()
        keys = list(onto.allergens)
        anchors = [f"{onto.allergens[k]['label_en']}: {onto.allergens[k]['description_en']}" for k in keys]
        vecs = dense.encode([w for _, w in unresolved] + anchors)
        n = len(unresolved)
        for i, (item, w) in enumerate(unresolved):
            sims = [float(vecs[i] @ vecs[n + j]) for j in range(len(keys))]
            j = max(range(len(keys)), key=lambda x: sims[x])
            if sims[j] >= 0.55:
                flags.append(ReviewFlag(kind="embedding_candidate", span=item.original, section=item.section,
                                        message=f"'{w}' is semantically close to {keys[j]}. Check the label.",
                                        possible_allergens=[keys[j]], confidence=round(sims[j], 3)))
            else:
                still.append((item, w))
        stages.append(StageTrace(name="embedding", status="ran", detail=dense.model_name))
    else:
        still = unresolved
        stages.append(StageTrace(name="embedding", status="skipped",
                                 detail="sentence-transformers not installed" if use_dense else "disabled"))

    # Stage 5: LLM reasoner (optional)
    llm_out = llm.reason_allergens(block, [i.original for i, _ in still]) if use_llm else None
    if llm_out is not None:
        for d in llm_out.detections:
            known = any(e.allergen == d.allergen for e in evidence)
            if not known:
                evidence.append(Evidence(allergen=d.allergen, section=d.section, span=d.span, matched_term=d.span,
                                         stage="llm", confidence=d.confidence, uncertain=d.confidence < 0.9,
                                         note=d.rationale or None))
        stages.append(StageTrace(name="llm", status="ran", detail=settings.LLM_MODEL))
    else:
        stages.append(StageTrace(name="llm", status="skipped",
                                 detail="no LLM API key configured" if not llm.is_configured() else "disabled or failed"))

    # Guardrail: everything not understood is surfaced, never ignored
    seen_unparsed = set()
    for item, w in still:
        if item.original in seen_unparsed:
            continue
        seen_unparsed.add(item.original)
        flags.append(ReviewFlag(kind="unparsed", span=item.original, section=item.section,
                                message=f"Could not interpret '{item.original}'. Check this ingredient on the pack."))
    if len(normalize(block)) < 8:
        flags.insert(0, ReviewFlag(kind="no_text", span="", message="No readable ingredient list. Treat this product as unknown.",
                                   possible_allergens=list(get_ontology().allergens)))
    if lang.get("warning"):
        flags.insert(0, ReviewFlag(kind="language", span=lang["name"], message=lang["warning"]))

    findings = _aggregate(evidence, lang.get("code"))
    contains = [f.allergen for f in findings if f.section == "contains"]
    # An ambiguity is moot when every allergen it could hide is already confirmed as an ingredient
    flags = [f for f in flags if not (f.kind == "ambiguous" and set(f.possible_allergens) <= set(contains))]
    may = [f.allergen for f in findings if f.section == "may_contain"]
    return AllergenReport(language=lang, sections={"ingredients": sec["ingredients"], "may_contain": sec["may_contain"],
                                                   "triggers": sec["triggers"]},
                          findings=findings, contains=contains, may_contain=may, review_flags=_dedupe(flags),
                          false_friends_ignored=sorted(ff_all), stages=stages, item_count=len(items))


def _aggregate(evidence: list[Evidence], lang: str | None) -> list[AllergenFinding]:
    onto = get_ontology()
    by: dict[str, list[Evidence]] = {}
    for e in evidence:
        by.setdefault(e.allergen, []).append(e)
    out = []
    for key in onto.allergens:
        evs = by.get(key)
        if not evs:
            continue
        section = "contains" if any(e.section == "contains" for e in evs) else "may_contain"
        rel = [e for e in evs if e.section == section]
        out.append(AllergenFinding(allergen=key, label=onto.label(key), section=section,
                                   confidence=max(e.confidence for e in rel),
                                   uncertain=all(e.uncertain for e in rel), evidence=_dedupe_ev(evs)))
    return out


def _dedupe_ev(evs: list[Evidence]) -> list[Evidence]:
    seen, out = set(), []
    for e in evs:
        k = (e.span, e.matched_term, e.section)
        if k not in seen:
            seen.add(k)
            out.append(e)
    return out


def _dedupe(flags: list[ReviewFlag]) -> list[ReviewFlag]:
    seen, out = set(), []
    for f in flags:
        k = (f.kind, f.span)
        if k not in seen:
            seen.add(k)
            out.append(f)
    return out


def merge_off_tags(report: AllergenReport, allergens_tags: list | None, traces_tags: list | None) -> AllergenReport:
    """Add Open Food Facts' own allergen/trace tags as evidence (belt and braces)."""
    onto = get_ontology()
    tag_map = {v["off_tag"]: k for k, v in onto.allergens.items()}
    evidence = [e for f in report.findings for e in f.evidence]
    for tags, section in ((allergens_tags or [], "contains"), (traces_tags or [], "may_contain")):
        for tag in tags:
            key = tag_map.get(tag)
            if key:
                evidence.append(Evidence(allergen=key, section=section, span=tag, matched_term=tag,
                                         stage="off_tags", confidence=0.9, note="Open Food Facts allergen tag"))
    report.findings = _aggregate(evidence, None)
    report.contains = [f.allergen for f in report.findings if f.section == "contains"]
    report.may_contain = [f.allergen for f in report.findings if f.section == "may_contain"]
    return report

"""
Lightweight language identification for ingredient lists.

Ingredient lists are short and stop-word poor, so general-purpose detectors are
unreliable on them. We score each candidate language with (a) function words and
(b) high-frequency food vocabulary, plus (c) orthographic cues (ñ, ç, ß, ã...).
Only English and Spanish are supported; anything else raises a warning.
"""
from __future__ import annotations

import re

from .text import normalize

LEXICON = {
    "en": "and of with may contain traces ingredients sugar salt water flour oil milk wheat egg eggs butter cream "
          "cheese natural flavouring flavourings emulsifier preservative acid powder whole skimmed vegetable "
          "starch syrup yeast cocoa from contains dried rice sunflower juice concentrate colour seeds",
    "es": "de y con del puede contener trazas ingredientes azucar sal agua harina aceite leche trigo huevo "
          "mantequilla nata queso natural aroma aromas emulgente emulsionante conservante acido polvo entera "
          "desnatada vegetal almidon jarabe levadura cacao contiene arroz girasol zumo colorante semillas "
          "las los la el en sin elaborado",
    "fr": "et de du des avec peut contenir traces ingredients sucre sel eau farine huile lait ble oeuf oeufs "
          "beurre creme fromage arome aromes emulsifiant conservateur acide poudre entier ecreme vegetale amidon "
          "sirop levure cacao contient riz tournesol jus colorant graines le la les",
    "de": "und mit kann spuren enthalten zutaten zucker salz wasser mehl ol milch weizen ei eier butter sahne "
          "kase aroma emulgator konservierungsstoff saure pulver vollmilch pflanzliches starke sirup hefe kakao "
          "enthalt reis sonnenblumenol saft farbstoff samen der die das von",
    "it": "e di con puo contenere tracce ingredienti zucchero sale acqua farina olio latte grano uovo uova burro "
          "panna formaggio aroma aromi emulsionante conservante acido polvere intero scremato vegetale amido "
          "sciroppo lievito cacao contiene riso girasole succo colorante semi il lo la del",
    "pt": "e de com pode conter tracos ingredientes acucar sal agua farinha oleo leite trigo ovo ovos manteiga "
          "natas queijo aroma aromas emulsionante conservante acido po inteiro magro vegetal amido xarope "
          "levedura cacau contem arroz girassol sumo corante sementes do da dos",
    "ca": "i de amb pot contenir traces ingredients sucre sal aigua farina oli llet blat ou ous mantega nata "
          "formatge aroma aromes emulsionant conservant acid pols sencera vegetal midó xarop llevat cacau conte "
          "arros gira-sol suc colorant llavors el la els les",
    "nl": "en van met kan sporen bevatten ingredienten suiker zout water bloem olie melk tarwe ei eieren boter "
          "room kaas aroma emulgator conserveermiddel zuur poeder volle plantaardige zetmeel stroop gist cacao "
          "bevat rijst zonnebloem sap kleurstof zaden het de",
}
NAMES = {"en": "English", "es": "Spanish", "fr": "French", "de": "German", "it": "Italian",
         "pt": "Portuguese", "ca": "Catalan", "nl": "Dutch"}
ORTHO = {"es": r"[ñ¿¡]|ción\b", "pt": r"[ãõç]|ção\b", "fr": r"[èêëîœç]|\bœ", "de": r"[äöüß]",
         "ca": r"l·l|[òï]", "it": r"[ìù]|\bè\b", "nl": r"ij\b|\bvan\b"}
_SETS = {k: set(v.split()) for k, v in LEXICON.items()}


def detect_language(text: str) -> dict:
    raw = text or ""
    toks = re.findall(r"[a-z]+", normalize(raw))
    if len(toks) < 2:
        return {"code": "und", "name": "Undetermined", "confidence": 0.0, "supported": True,
                "scores": {}, "warning": None}
    scores = {}
    for lang, vocab in _SETS.items():
        hits = sum(1 for t in toks if t in vocab)
        scores[lang] = hits / len(toks)
    for lang, pat in ORTHO.items():
        n = len(re.findall(pat, raw.lower()))
        scores[lang] = scores.get(lang, 0) + min(n, 3) * 0.08
    ranked = sorted(scores.items(), key=lambda kv: -kv[1])
    (best, s1), (second, s2) = ranked[0], ranked[1]
    if s1 < 0.08:
        return {"code": "und", "name": "Undetermined", "confidence": round(s1, 3), "supported": True,
                "scores": {k: round(v, 3) for k, v in ranked[:4]}, "warning": None}
    confidence = round(min(1.0, s1 / (s1 + s2 + 1e-9)), 3)
    supported = best in ("en", "es")
    warning = None
    if not supported:
        warning = (f"This label looks {NAMES[best]}. Only English and Spanish are fully supported: "
                   "allergen terms in other languages may be missed. Check the label yourself.")
    return {"code": best, "name": NAMES[best], "confidence": confidence, "supported": supported,
            "scores": {k: round(v, 3) for k, v in ranked[:4]}, "warning": warning}

"""
Estimated NOVA processing group for products where Open Food Facts has none.

Marker-based classifier following the published NOVA definitions (Monteiro et al.)
and the marker lists Open Food Facts uses: group 4 = ingredients or additive
classes rarely used in home cooking (glucose syrup, hydrolysed protein, flavourings,
emulsifiers, sweeteners...), group 3 = foods with added salt/sugar/oil/fat,
group 2 = processed culinary ingredients, group 1 = unprocessed or minimally processed.
"""
from __future__ import annotations

import re

from . import additives
from .text import normalize

NOVA4_INGREDIENTS = [
    "jarabe de glucosa", "glucose syrup", "jarabe de fructosa", "fructose syrup", "glucose-fructose", "jarabe de maiz",
    "corn syrup", "maltodextrin", "maltodextrina", "dextrosa", "dextrose", "azucar invertido", "invert sugar",
    "proteina hidrolizada", "hydrolysed protein", "hydrolyzed protein", "aislado de proteina", "protein isolate",
    "almidon modificado", "modified starch", "hidrogenad", "hydrogenated", "interesterified", "aroma", "aromas",
    "flavouring", "flavoring", "natural flavour", "potenciador", "flavour enhancer", "edulcorante", "sweetener",
    "emulgente", "emulsionante", "emulsifier", "espesante", "thickener", "gelificante", "colorante", "colour",
    "lactosuero", "suero de leche", "whey", "caseinato", "caseinate", "lactosa", "lactose", "gluten de trigo",
    "wheat gluten", "fibra soluble", "inulina", "inulin", "oligofructos", "humectante", "antiaglomerante",
    "glaseado", "glazing agent", "carboximetilcelulosa", "goma xantana", "xanthan",
]
NOVA4_CLASSES = {"colour", "emulsifier", "sweetener", "flavour-enhancer", "thickener", "gelling-agent",
                 "glazing-agent", "anti-foaming-agent", "bulking-agent", "carbonating-agent", "humectant",
                 "emulsifying-salts", "firming-agent", "foaming-agent", "sequestrant"}
CULINARY = ["sal", "salt", "azucar", "sugar", "aceite", "oil", "mantequilla", "butter", "vinagre", "vinegar",
            "miel", "honey", "manteca", "lard", "jarabe", "syrup", "nata", "cream"]


def estimate_nova(ingredient_text: str) -> dict:
    norm = normalize(ingredient_text or "")
    if len(norm) < 3:
        return {"group": None, "estimated": True, "markers": [], "method": "insufficient text"}
    markers4 = [m for m in NOVA4_INGREDIENTS if re.search(rf"(?<![a-z]){re.escape(m)}", norm)]
    for a in additives.find_additives(ingredient_text):
        if set(a.get("functions", [])) & NOVA4_CLASSES:
            markers4.append(f"{a['code']} ({', '.join(a['functions'])})")
    markers4 = sorted(set(markers4))
    markers4 = [m for m in markers4 if not any(m != o and m in o for o in markers4)]  # "aroma" ⊂ "aromas"
    if markers4:
        return {"group": 4, "estimated": True, "markers": markers4[:6], "method": "marker-based"}
    items = [i for i in re.split(r"[,;()]", norm) if i.strip()]
    culinary = [c for c in CULINARY if re.search(rf"(?<![a-z]){c}(?![a-z])", norm)]
    if culinary and len(items) <= 2 and all(any(c in i for c in CULINARY) for i in items):
        return {"group": 2, "estimated": True, "markers": culinary, "method": "marker-based"}
    if culinary or additives.find_additives(ingredient_text):
        return {"group": 3, "estimated": True, "markers": culinary, "method": "marker-based"}
    return {"group": 1, "estimated": True, "markers": [], "method": "marker-based"}

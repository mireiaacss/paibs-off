"""
Build data/additives/e_numbers.json from the Open Food Facts additives taxonomy
plus our curated, neutral notes (data/additives/curated_notes.json).

    python scripts/build_additives.py                 # downloads the taxonomy
    python scripts/build_additives.py path/to/additives.json

The OFF taxonomy (ODbL) provides names (EN/ES), technological functions and
EFSA re-evaluation metadata. The curated layer adds allergen links and EU
labelling rules, which the taxonomy does not encode.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "additives" / "e_numbers.json"
CURATED = ROOT / "data" / "additives" / "curated_notes.json"
URL = "https://static.openfoodfacts.org/data/taxonomies/additives.json"

FUNCTION_ES = {
    "acidity-regulator": "regulador de acidez", "antioxidant": "antioxidante", "preservative": "conservante",
    "colour": "colorante", "emulsifier": "emulgente", "stabiliser": "estabilizante", "thickener": "espesante",
    "gelling-agent": "gelificante", "sweetener": "edulcorante", "flavour-enhancer": "potenciador del sabor",
    "raising-agent": "gasificante", "humectant": "humectante", "anti-caking-agent": "antiaglomerante",
    "glazing-agent": "agente de recubrimiento", "acid": "acidulante", "firming-agent": "endurecedor",
    "flour-treatment-agent": "agente de tratamiento de harina", "bulking-agent": "agente de carga",
    "sequestrant": "secuestrante", "carrier": "soporte", "foaming-agent": "espumante",
    "anti-foaming-agent": "antiespumante", "propellent-gas": "gas propelente", "packaging-gas": "gas de envasado",
    "emulsifying-salts": "sales de fundido", "modified-starch": "almidón modificado", "colour-retention-agent": "estabilizador del color",
}


def _clean_name(name: str) -> str:
    return re.sub(r"^E\s?\d+[a-z]*\s*[-–]\s*", "", name or "", flags=re.I).strip()


def build(taxonomy: dict, curated: dict) -> dict:
    out = {}
    for key, entry in taxonomy.items():
        num = (entry.get("e_number") or {}).get("en")
        if not num or not key.startswith("en:e"):
            continue
        code = "E" + key[4:].upper().replace("I", "i").replace("V", "v").replace("X", "x")
        code = re.sub(r"^E(\d+)([A-D])", lambda m: "E" + m.group(1) + m.group(2).lower(), code)
        if not re.fullmatch(r"E\d{3,4}[a-z]*", code):
            continue
        names = entry.get("name", {})
        classes = [c.strip().replace("en:", "") for c in (entry.get("additives_classes", {}).get("en") or "").split(",") if c.strip()]
        rec = {
            "code": code,
            "name_en": _clean_name(names.get("en") or names.get("xx") or code),
            "name_es": _clean_name(names.get("es") or names.get("en") or code),
            "functions": classes,
            "functions_es": [FUNCTION_ES.get(c, c.replace("-", " ")) for c in classes],
            "efsa_evaluation_date": (entry.get("efsa_evaluation_date") or {}).get("en"),
            "efsa_evaluation_url": (entry.get("efsa_evaluation_url") or {}).get("en"),
            "efsa_overexposure_risk": ((entry.get("efsa_evaluation_overexposure_risk") or {}).get("en") or "").replace("en:", "") or None,
            "vegan": (entry.get("vegan") or {}).get("en"),
            "vegetarian": (entry.get("vegetarian") or {}).get("en"),
            "parents": [p.replace("en:e", "E") for p in entry.get("parents", [])],
        }
        out[code] = rec
    # Curated layer (allergen links, labelling rules, regulatory status)
    for code, note in curated["notes"].items():
        targets = [c for c in out if c == code or (note.get("include_subtypes") and re.fullmatch(code + r"[a-z]*", c))]
        if not targets:
            out[code] = {"code": code, "name_en": note.get("name_en", code), "name_es": note.get("name_es", code),
                         "functions": note.get("functions", []), "functions_es": [], "parents": []}
            targets = [code]
        for t in targets:
            out[t].update({k: v for k, v in note.items() if k not in ("include_subtypes",)})
    return dict(sorted(out.items(), key=lambda kv: (int(re.match(r"E(\d+)", kv[0]).group(1)), kv[0])))


def main() -> None:
    if len(sys.argv) > 1:
        taxonomy = json.loads(Path(sys.argv[1]).read_text())
    else:
        taxonomy = requests.get(URL, timeout=60, headers={"User-Agent": "PAIBS-AllergenScanner/1.0"}).json()
    curated = json.loads(CURATED.read_text())
    data = build(taxonomy, curated)
    OUT.write_text(json.dumps({"source": "Open Food Facts additives taxonomy (ODbL) + curated notes",
                               "count": len(data), "additives": data}, ensure_ascii=False, indent=1))
    print(f"wrote {len(data)} additives to {OUT}")


if __name__ == "__main__":
    main()

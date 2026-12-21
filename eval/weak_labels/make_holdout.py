"""
Freeze the 300-product weak-label holdout BEFORE any v2 ontology work (leakage prevention).

    python -m eval.weak_labels.make_holdout

Population: OFF Spain index products with Spanish or English ingredient text and a non-empty
allergens_tags field. Selection: the 300 products with the smallest SHA-256(seed + barcode),
which is deterministic and independent of row order in the dump.

Leakage rules (enforced by backend/tests/test_weak_labels.py):
  * holdout_codes.txt is written once and committed; it is never regenerated after ontology edits.
  * the A2 hand-check sample and every ontology change in v2 come from non-holdout products.
  * the B1 trace model never trains on holdout products.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))

from backend.app import off_index  # noqa: E402

SEED = "labelcheck-v2-holdout"
N = 300
OUT = HERE / "holdout_codes.txt"


def main() -> int:
    if OUT.exists():
        print(f"{OUT} already exists: the holdout is frozen. Delete it only if you rebuild from scratch.")
        return 1
    con = off_index.connection()
    if con is None or off_index.path() != off_index.FULL:
        sys.exit("Needs the full index: run scripts/build_off_subset.py first.")
    pool = []
    for r in con.execute("SELECT * FROM products WHERE allergens_tags != '[]'"):
        p = off_index.row_to_product(r)
        if off_index.ingredients(p)[0]:
            pool.append(p["code"])
    pool.sort(key=lambda c: hashlib.sha256(f"{SEED}:{c}".encode()).hexdigest())
    codes = sorted(pool[:N])
    meta = off_index.meta()
    OUT.write_text(f"# Frozen weak-label holdout: {N} of {len(pool)} eligible products\n"
                   f"# dataset revision {(meta.get('dataset_revision') or {}).get('sha')}, seed {SEED!r}\n"
                   + "\n".join(codes) + "\n")
    print(f"Froze {len(codes)} holdout codes out of {len(pool)} eligible -> {OUT}")
    return 0


def load() -> set[str]:
    return {l.strip() for l in OUT.read_text().splitlines() if l.strip() and not l.startswith("#")}


if __name__ == "__main__":
    sys.exit(main())

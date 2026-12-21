"""
B1: train the "hidden trace risk" model on OFF Spain.

    python scripts/train_trace_model.py        # needs the full index + data/off_es/audit.parquet

Task: for 7 major allergens, predict the probability that a product carries a "may contain" warning
for it, from what is NOT the warning itself: the ingredients section of the text (the may-contain
sentences are cut out first, otherwise the label would leak into the features), the product's
categories and its brand.

Labels: the product declares the allergen as a trace (OFF traces_tags, or a may-contain sentence our
resolver attributes to it). Products that contain the allergen as an ingredient are excluded for that
allergen. Caveat: an empty traces field can mean "no traces" or "nobody entered them", so negatives
are noisy and measured precision is a lower bound.

Split: holdout products (eval/weak_labels) are excluded. The rest is split by BRAND with
GroupShuffleSplit (70% train / 10% validation / 20% test), so a manufacturer's labelling habits can't
leak from train to test. Brandless products are their own group. Seed fixed.

Models: TF-IDF (word 1-2-grams) + category and brand one-hots -> logistic regression, one per
allergen. Baseline: the training-set trace rate of the product's most specific category with >= 30
training products (global rate otherwise). Metrics on the test brands: PR-AUC and recall at
precision >= 0.70. The app threshold is chosen on validation for precision >= 0.70.

Outputs: data/models/trace_risk.npz (plain arrays read by backend/app/trace_model.py with numpy only;
a parity check against scikit-learn's predict_proba runs before saving), data/models/trace_risk_card.json
(metrics, data version, library versions), eval/results/trace_model_pr.json (PR curves for the figure).
Needs the offline extras: pip install -r scripts/requirements-offline.txt
"""
from __future__ import annotations

import json
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

ALLERGENS = ["Nuts", "Peanuts", "Milk", "Gluten", "Eggs", "Soy", "Sesame"]
SEED = 20261220
TARGET_PRECISION = 0.70
MODEL_DIR = ROOT / "data" / "models"
MIN_CAT = 30
MIN_VAL_RECALL = 0.05
SIDE_WEIGHT = 0.5   # weight of the category/brand one-hots next to the l2-normalised text vector


def ingredients_only(text: str) -> str:
    from backend.app.sections import extract_ingredient_block, split_sections
    from backend.app.text import normalize
    return normalize(split_sections(extract_ingredient_block(text))["ingredients"])


def recall_at_precision(y, s, p_min):
    from sklearn.metrics import precision_recall_curve
    pr, rc, th = precision_recall_curve(y, s)
    ok = pr >= p_min
    return float(rc[ok].max()) if ok.any() else 0.0


def threshold_for_precision(y, s, p_min):
    from sklearn.metrics import precision_recall_curve
    pr, rc, th = precision_recall_curve(y, s)
    for p, t in zip(pr[:-1], th):
        if p >= p_min:
            return float(t)
    return 1.01   # never fires


def main() -> int:
    import pyarrow.parquet as pq
    import scipy.sparse as sp
    import sklearn
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import average_precision_score, precision_recall_curve
    from sklearn.model_selection import GroupShuffleSplit
    from sklearn.preprocessing import MultiLabelBinarizer

    from backend.app import off_index
    from eval.weak_labels.make_holdout import load as load_holdout

    t0 = time.time()
    holdout = load_holdout()
    audit = {r["code"]: r for r in pq.read_table(ROOT / "data" / "off_es" / "audit.parquet").to_pylist()}
    con = off_index.connection()
    rows = []
    for r in con.execute("SELECT * FROM products"):
        p = off_index.row_to_product(r)
        a = audit.get(p["code"])
        if a is None or p["code"] in holdout:
            continue
        text = ingredients_only(off_index.ingredients(p)[0])
        if len(text) < 10:
            continue
        # OFF brand tags differ in case ("xx:LU" / "xx:lu"): lower-case them so one manufacturer
        # can't sit on both sides of the brand split
        brand = (p["brand_tag"] or "").lower()
        rows.append({"code": p["code"], "text": text, "cats": p["categories"], "brand": brand,
                     "group": brand or f"nobrand:{p['code']}",
                     "contains": set(a["ours_contains"]) | set(a["off_contains"]),
                     "traces": (set(a["ours_may"]) | set(a["off_may"]))})
    print(f"{len(rows):,} products with ingredient text (holdout excluded) in {time.time() - t0:.0f} s")
    groups = np.array([r["group"] for r in rows])
    idx = np.arange(len(rows))
    g1 = GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=SEED)
    trval, test = next(g1.split(idx, groups=groups))
    g2 = GroupShuffleSplit(n_splits=1, test_size=0.125, random_state=SEED)   # 10% of the total
    tr_i, va_i = next(g2.split(trval, groups=groups[trval]))
    train, val = trval[tr_i], trval[va_i]
    assert not set(groups[train]) & set(groups[test]) and not set(groups[val]) & set(groups[test])

    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=5, max_features=40000, sublinear_tf=True, dtype=np.float32)
    Xt_tr = vec.fit_transform([rows[i]["text"] for i in train])
    cat_counts = Counter(c for i in train for c in rows[i]["cats"])
    cat_vocab = sorted(c for c, k in cat_counts.items() if k >= 20)
    brand_counts = Counter(rows[i]["brand"] for i in train if rows[i]["brand"])
    brand_vocab = sorted(b for b, k in brand_counts.items() if k >= 20)
    mlb_c = MultiLabelBinarizer(classes=cat_vocab, sparse_output=True).fit([cat_vocab])
    mlb_b = MultiLabelBinarizer(classes=brand_vocab, sparse_output=True).fit([brand_vocab])

    import warnings
    warnings.filterwarnings("ignore", message="unknown class")

    def feats(ids, Xt=None):
        Xt = vec.transform([rows[i]["text"] for i in ids]) if Xt is None else Xt
        Xc = mlb_c.transform([[c for c in rows[i]["cats"] if c in mlb_c.classes_] for i in ids]).astype(np.float32)
        Xb = mlb_b.transform([[rows[i]["brand"]] if rows[i]["brand"] in brand_vocab else [] for i in ids]).astype(np.float32)
        return sp.hstack([Xt, Xc * SIDE_WEIGHT, Xb * SIDE_WEIGHT]).tocsr()

    X_tr, X_va, X_te = feats(train, Xt_tr), feats(val), feats(test)

    def base_rate_model(a):
        """Category prior from training data: rate of the most specific category with >= MIN_CAT products."""
        n, k = Counter(), Counter()
        for i in train:
            if a in rows[i]["contains"]:
                continue
            for c in rows[i]["cats"]:
                n[c] += 1
                k[c] += a in rows[i]["traces"]
        elig = [i for i in train if a not in rows[i]["contains"]]
        glob = sum(a in rows[i]["traces"] for i in elig) / len(elig)

        def score(i):
            for c in reversed(rows[i]["cats"]):
                if n[c] >= MIN_CAT:
                    return k[c] / n[c]
            return glob
        return score

    models, card, curves = {}, {}, {}
    for a in ALLERGENS:
        def split(ids, X):
            keep = [j for j, i in enumerate(ids) if a not in rows[i]["contains"]]
            y = np.array([a in rows[ids[j]]["traces"] for j in keep], dtype=int)
            return X[keep], y, [ids[j] for j in keep]
        Xa, ya, _ = split(train, X_tr)
        Xv, yv, _ = split(val, X_va)
        Xe, ye, te_ids = split(test, X_te)
        clf = LogisticRegression(C=2.0, max_iter=2000, solver="liblinear", class_weight="balanced", random_state=SEED)
        clf.fit(Xa, ya)
        s_te = clf.predict_proba(Xe)[:, 1]
        base = base_rate_model(a)
        b_te = np.array([base(i) for i in te_ids])
        s_va = clf.predict_proba(Xv)[:, 1]
        thr = threshold_for_precision(yv, s_va, TARGET_PRECISION)
        val_recall = float((s_va[yv == 1] >= thr).mean()) if yv.any() else 0.0
        # The hint ships for an allergen only if, on VALIDATION, the threshold is reachable and catches
        # at least MIN_VAL_RECALL of positives. Test metrics are reported, never used to choose.
        enabled = thr <= 1.0 and val_recall >= MIN_VAL_RECALL
        fired = s_te >= thr
        card[a] = {"n_train": int(len(ya)), "n_test": int(len(ye)), "test_positives": int(ye.sum()),
                   "base_rate_test": round(float(ye.mean()), 4),
                   "pr_auc_model": round(float(average_precision_score(ye, s_te)), 4),
                   "pr_auc_baseline": round(float(average_precision_score(ye, b_te)), 4),
                   "recall_at_p70_model": round(recall_at_precision(ye, s_te, TARGET_PRECISION), 4),
                   "recall_at_p70_baseline": round(recall_at_precision(ye, b_te, TARGET_PRECISION), 4),
                   "threshold": round(thr, 4), "val_recall_at_threshold": round(val_recall, 4),
                   "hint_enabled": bool(enabled),
                   "test_precision_at_threshold": round(float(ye[fired].mean()), 4) if fired.any() else None,
                   "test_recall_at_threshold": round(float(fired[ye == 1].mean()), 4) if ye.any() else None}
        pr, rc, _ = precision_recall_curve(ye, s_te)
        pb, rb, _ = precision_recall_curve(ye, b_te)
        step = max(1, len(pr) // 300)
        curves[a] = {"model": {"precision": pr[::step].round(4).tolist(), "recall": rc[::step].round(4).tolist()},
                     "baseline": {"precision": pb[::max(1, len(pb) // 300)].round(4).tolist(),
                                  "recall": rb[::max(1, len(rb) // 300)].round(4).tolist()},
                     "base_rate": card[a]["base_rate_test"]}
        models[a] = {"coef": clf.coef_.astype(np.float32), "intercept": float(clf.intercept_[0]),
                     "threshold": thr if enabled else 9.0}
        print(f"  {a:<8} PR-AUC {card[a]['pr_auc_model']:.3f} vs baseline {card[a]['pr_auc_baseline']:.3f} | "
              f"recall@P70 {card[a]['recall_at_p70_model']:.3f} vs {card[a]['recall_at_p70_baseline']:.3f} "
              f"(test n={len(ye)}, positives {int(ye.sum())})")

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    meta = off_index.meta()
    info = {"task": "P(product declares a 'may contain' for allergen | ingredients section, categories, brand)",
            "allergens": ALLERGENS, "seed": SEED, "target_precision": TARGET_PRECISION,
            "split": "GroupShuffleSplit by lower-cased brand_tag: 70% train / 10% val / 20% test; holdout excluded",
            "n_products": len(rows), "n_train": int(len(train)), "n_val": int(len(val)), "n_test": int(len(test)),
            "n_brands_test": int(len(set(groups[test]))),
            "features": {"tfidf_vocab": len(vec.vocabulary_), "categories": len(cat_vocab), "brands": len(brand_vocab)},
            "dataset_revision": (meta.get("dataset_revision") or {}).get("sha"), "extracted_at": meta.get("extracted_at"),
            "sklearn": sklearn.__version__, "numpy": np.__version__, "metrics_test": card,
            "trained_at": time.strftime("%Y-%m-%d"), "seconds": round(time.time() - t0)}
    terms = np.array(sorted(vec.vocabulary_, key=vec.vocabulary_.get))
    W = np.vstack([models[a]["coef"] for a in ALLERGENS]).astype(np.float32)
    meta_out = {**info, "side_weight": SIDE_WEIGHT, "metrics_test": card}
    np.savez_compressed(MODEL_DIR / "trace_risk.npz", terms=terms, idf=vec.idf_.astype(np.float32),
                        categories=np.array(cat_vocab), brands=np.array(brand_vocab), coef=W,
                        intercept=np.array([models[a]["intercept"] for a in ALLERGENS], dtype=np.float32),
                        threshold=np.array([models[a]["threshold"] for a in ALLERGENS], dtype=np.float32),
                        meta=np.array(json.dumps(meta_out)))
    # Parity: the numpy runtime must reproduce scikit-learn on test products
    from backend.app import trace_model
    trace_model.load.cache_clear()
    m = trace_model.load()
    sample = test[:300]
    Xs = feats(sample)
    ref = 1 / (1 + np.exp(-(Xs @ W.T + m["b"])))
    got = np.array([[1 / (1 + np.exp(-(m["W"][k] @ trace_model._features(m, rows[i]["text"], rows[i]["cats"],
                                                                           rows[i]["brand"]) + m["b"][k])))
                     for k in range(len(ALLERGENS))] for i in sample])
    gap = float(np.abs(ref - got).max())
    print(f"Parity numpy runtime vs scikit-learn on {len(sample)} test products: max |dp| = {gap:.2e}")
    assert gap < 1e-4, "runtime features differ from training features"
    (MODEL_DIR / "trace_risk_card.json").write_text(json.dumps(info, indent=1) + "\n")
    (ROOT / "eval" / "results" / "trace_model_pr.json").write_text(json.dumps(curves) + "\n")
    size = (MODEL_DIR / "trace_risk.npz").stat().st_size / 1e6
    print(f"Saved model ({size:.1f} MB) and card in {time.time() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())

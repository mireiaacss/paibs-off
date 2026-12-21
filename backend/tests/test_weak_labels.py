"""Leakage rules for the frozen weak-label holdout."""
import csv
from pathlib import Path

from eval.weak_labels.make_holdout import load

ROOT = Path(__file__).resolve().parents[2]


def test_holdout_is_frozen_at_300():
    assert len(load()) == 300


def test_hand_check_sample_never_uses_holdout_products():
    sample = ROOT / "eval" / "data_audit" / "disagreements_sample.csv"
    codes = {r["code"] for r in csv.DictReader(open(sample, encoding="utf-8"))}
    assert codes and not codes & load()
